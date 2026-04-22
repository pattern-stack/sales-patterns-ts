/**
 * BridgeMetricsReporter — periodic structured-log sampler for
 * `bridge_delivery` ledger state.
 *
 * Runs on a timer (default 60s, configurable via `BRIDGE_METRICS_INTERVAL_MS`)
 * and emits ONE `Logger.log` line per tick describing counts of
 * bridge-delivery rows that transitioned through each terminal status in
 * the last tick window, grouped by `(status, event_type, skip_reason)`.
 *
 * Why a sampler rather than in-handler logs: `src/shared/subsystems/bridge/`
 * is a vendored copy of the upstream codegen-patterns runtime (ADR-023
 * §Consumer adoption forbids hand-patching the vendored runtime). The
 * sampler reads the ledger at the SQL layer — no vendored edits required.
 *
 * Why aggregate-per-tick rather than per-row: deliveries are expected to
 * flow at bulk-sync cadence (one event per persisted CRM record). Per-row
 * logs would be noisy and duplicative of the ledger itself; aggregates
 * match the "counts per event type of delivered/skipped/failed" shape
 * requested in BRIDGE-D acceptance.
 *
 * See `docs/RUNBOOK-bridge.md` §Sampler for how to interpret the log line
 * and the ad-hoc SQL queries operators run off the same ledger.
 *
 * Not shipped as part of the bridge subsystem install: lives in
 * `src/shared/observability/` as a CRM-owned consumer of the bridge ledger.
 */
import { Inject, Injectable, Logger, type OnModuleInit, type OnModuleDestroy } from '@nestjs/common';
import { SchedulerRegistry } from '@nestjs/schedule';
import { and, eq, gt, sql } from 'drizzle-orm';

import { DRIZZLE } from '../constants/tokens';
import { bridgeDelivery } from '../subsystems/bridge/bridge-delivery.schema';
import { domainEvents } from '../subsystems/events/domain-events.schema';
import type { DrizzleDB } from '../database/database.module';

const INTERVAL_NAME = 'bridge-metrics-tick';

/** Default sampling interval (1 minute). */
const DEFAULT_INTERVAL_MS = 60_000;

/** Minimum allowed interval — guards against env misconfig producing a hot loop. */
const MIN_INTERVAL_MS = 1_000;

export interface BridgeMetricsRow {
  status: 'pending' | 'delivered' | 'skipped' | 'failed';
  eventType: string;
  skipReason: string | null;
  count: number;
}

export interface BridgeMetricsTick {
  windowStart: Date;
  windowEnd: Date;
  rows: BridgeMetricsRow[];
}

@Injectable()
export class BridgeMetricsReporter implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(BridgeMetricsReporter.name);
  private readonly intervalMs: number;
  private lastTickAt: Date;

  constructor(
    @Inject(DRIZZLE) private readonly db: DrizzleDB,
    private readonly scheduler: SchedulerRegistry,
  ) {
    this.intervalMs = this.resolveIntervalMs();
    // Initialize the window tail at boot so the first tick reports only
    // deliveries that transitioned after the reporter started.
    this.lastTickAt = new Date();
  }

  onModuleInit(): void {
    this.logger.log(
      `BridgeMetricsReporter starting (intervalMs=${this.intervalMs}). ` +
        `See RUNBOOK-bridge.md §Sampler for interpretation.`,
    );
    const timer = setInterval(() => {
      void this.tick();
    }, this.intervalMs);
    // Allow the process to exit naturally in test runs — setInterval otherwise
    // pins the event loop open.
    timer.unref?.();
    this.scheduler.addInterval(INTERVAL_NAME, timer);
  }

  onModuleDestroy(): void {
    if (this.scheduler.getIntervals().includes(INTERVAL_NAME)) {
      this.scheduler.deleteInterval(INTERVAL_NAME);
    }
  }

  /**
   * Run one sampling tick. Public so tests can drive it deterministically
   * without waiting on the timer.
   */
  async tick(): Promise<BridgeMetricsTick> {
    const windowStart = this.lastTickAt;
    const windowEnd = new Date();
    this.lastTickAt = windowEnd;

    let rows: BridgeMetricsRow[] = [];
    try {
      rows = await this.sample(windowStart, windowEnd);
    } catch (err) {
      this.logger.error(
        `bridge metrics sample failed: ${(err as Error).message}`,
      );
      return { windowStart, windowEnd, rows: [] };
    }

    this.emit({ windowStart, windowEnd, rows });
    return { windowStart, windowEnd, rows };
  }

  private async sample(
    windowStart: Date,
    windowEnd: Date,
  ): Promise<BridgeMetricsRow[]> {
    // Terminal transitions land `delivered_at` for `delivered`, and leave
    // `attempted_at` as the most recent timestamp for `skipped`/`failed`.
    // A row's `attempted_at` is set at insert (drain / facade-eager path);
    // `delivered_at` updates only on successful delivery. Window the sample
    // on `COALESCE(delivered_at, attempted_at)` so terminal `skipped`/
    // `failed` rows are captured alongside `delivered`.
    const lastTransition = sql<Date>`COALESCE(${bridgeDelivery.deliveredAt}, ${bridgeDelivery.attemptedAt})`;

    const result = await this.db
      .select({
        status: bridgeDelivery.status,
        eventType: domainEvents.type,
        skipReason: bridgeDelivery.skipReason,
        count: sql<number>`COUNT(*)::int`,
      })
      .from(bridgeDelivery)
      .innerJoin(domainEvents, eq(bridgeDelivery.eventId, domainEvents.id))
      .where(
        and(
          gt(lastTransition, windowStart),
          // Bound the upper edge so a long-running tick can't double-count
          // rows that transitioned between sample and emit.
          sql`${lastTransition} <= ${windowEnd}`,
        ),
      )
      .groupBy(bridgeDelivery.status, domainEvents.type, bridgeDelivery.skipReason);

    return result.map((r) => ({
      status: r.status as BridgeMetricsRow['status'],
      eventType: r.eventType,
      skipReason: r.skipReason,
      count: r.count,
    }));
  }

  private emit(tick: BridgeMetricsTick): void {
    if (tick.rows.length === 0) {
      // Heartbeat — confirms the sampler is alive when deliveries are idle.
      // Cheap enough at default 60s cadence; operators rely on this signal
      // to distinguish "bridge quiet" from "reporter dead".
      this.logger.log(
        `bridge_metrics tick=empty window=[${tick.windowStart.toISOString()}..${tick.windowEnd.toISOString()}]`,
      );
      return;
    }

    // Summary totals first, then per-group detail. Kept on ONE log line (JSON-ish)
    // so log-aggregation tools can parse without multi-line joining.
    const totals = tick.rows.reduce(
      (acc, r) => {
        acc[r.status] = (acc[r.status] ?? 0) + r.count;
        return acc;
      },
      {} as Record<string, number>,
    );

    const detail = tick.rows
      .map(
        (r) =>
          `${r.eventType}|${r.status}${r.skipReason ? `:${r.skipReason}` : ''}=${r.count}`,
      )
      .join(' ');

    this.logger.log(
      `bridge_metrics tick window=[${tick.windowStart.toISOString()}..${tick.windowEnd.toISOString()}] ` +
        `totals=${JSON.stringify(totals)} detail=[${detail}]`,
    );
  }

  private resolveIntervalMs(): number {
    const raw = process.env['BRIDGE_METRICS_INTERVAL_MS'];
    if (!raw) return DEFAULT_INTERVAL_MS;
    const parsed = Number.parseInt(raw, 10);
    if (!Number.isFinite(parsed) || parsed < MIN_INTERVAL_MS) {
      new Logger(BridgeMetricsReporter.name).warn(
        `Ignoring BRIDGE_METRICS_INTERVAL_MS='${raw}' (invalid or < ${MIN_INTERVAL_MS}ms); ` +
          `using default ${DEFAULT_INTERVAL_MS}ms.`,
      );
      return DEFAULT_INTERVAL_MS;
    }
    return parsed;
  }
}

