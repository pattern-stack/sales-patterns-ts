/**
 * StackStatusService — on-demand runtime snapshot of the live stack.
 *
 * Pure SQL sampler over subsystem tables. Feeds GET /dev/status for operator
 * debugging (pool depths, recent sync_runs, cursor state, bridge delivery
 * histogram, failed jobs). No new tables, no new infra — read-only
 * reflection of state the subsystems already persist.
 *
 * See docs/handoff-observability-extraction.md §Stage 1 for the design
 * rationale and the Stage 3 extraction trigger.
 */
import { Inject, Injectable } from '@nestjs/common';
import { desc, eq, sql } from 'drizzle-orm';

import { DRIZZLE } from '../constants/tokens';
import { bridgeDelivery } from '../subsystems/bridge/bridge-delivery.schema';
import { domainEvents } from '../subsystems/events/domain-events.schema';
import { jobRuns } from '../subsystems/jobs/job-orchestration.schema';
import type { DrizzleDB } from '../database/database.module';
import { sync_runs } from '@modules/sync_runs/sync_run.entity';
import { sync_subscriptions } from '@modules/sync_subscriptions/sync_subscription.entity';

export interface PoolSnapshot {
  name: string;
  pending: number;
  running: number;
  /** p95 of (now - claimed_at) in ms over currently-running runs. null when empty. */
  claimed_age_p95_ms: number | null;
}

export interface SyncRunSnapshot {
  id: string;
  integrationId: string | null;
  provider: string;
  direction: string;
  entityType: string | null;
  status: string;
  recordsFound: number;
  recordsProcessed: number;
  durationMs: number | null;
  error: string | null;
  startedAt: Date;
  completedAt: Date | null;
}

export interface BridgeFailure {
  id: string;
  eventId: string;
  triggerId: string;
  eventType: string;
  skipReason: string | null;
  error: Record<string, unknown> | null;
  attemptedAt: Date;
}

export interface FailedJobSnapshot {
  id: string;
  jobType: string;
  pool: string;
  status: string;
  error: unknown;
  startedAt: Date | null;
  finishedAt: Date | null;
  attempts: number;
}

export interface CursorSnapshot {
  subscriptionId: string;
  integrationId: string;
  adapter: string;
  domain: string;
  lastCursor: unknown;
  lastSyncAt: Date | null;
}

export interface StackStatus {
  generatedAt: string;
  pools: PoolSnapshot[];
  sync_runs: { last_5_per_integration: SyncRunSnapshot[] };
  bridge: {
    last_24h_status_histogram: Record<string, number>;
    last_5_failures: BridgeFailure[];
  };
  jobs: { last_5_failed: FailedJobSnapshot[] };
  cursors: CursorSnapshot[];
}

@Injectable()
export class StackStatusService {
  constructor(@Inject(DRIZZLE) private readonly db: DrizzleDB) {}

  async snapshot(): Promise<StackStatus> {
    const [pools, syncRunRows, bridgeHist, bridgeFails, failedJobs, cursors] =
      await Promise.all([
        this.pools(),
        this.recentSyncRunsPerIntegration(5),
        this.bridgeLast24hHistogram(),
        this.recentBridgeFailures(5),
        this.recentFailedJobs(5),
        this.cursorSnapshots(),
      ]);

    return {
      generatedAt: new Date().toISOString(),
      pools,
      sync_runs: { last_5_per_integration: syncRunRows },
      bridge: {
        last_24h_status_histogram: bridgeHist,
        last_5_failures: bridgeFails,
      },
      jobs: { last_5_failed: failedJobs },
      cursors,
    };
  }

  /**
   * Aggregate `job_run` rows by pool with pending/running counts and a p95
   * of claimed-age over the running set. Empty pools (no pending, no
   * running) are omitted — this surface is "what's active"; for pool
   * configuration see pool-config.loader output.
   */
  private async pools(): Promise<PoolSnapshot[]> {
    // Raw SQL — Drizzle's select() builder omits AS-aliases on `sql<>`
    // expression columns, which the pg driver then can't map back by name.
    // Raw execute + explicit aliases keeps the result shape deterministic.
    const result = await this.db.execute(sql`
      SELECT
        pool AS name,
        COUNT(*) FILTER (WHERE status = 'pending')::int AS pending,
        COUNT(*) FILTER (WHERE status = 'running')::int AS running,
        (percentile_cont(0.95) WITHIN GROUP (
          ORDER BY EXTRACT(EPOCH FROM (now() - claimed_at)) * 1000
        ) FILTER (WHERE status = 'running' AND claimed_at IS NOT NULL))::int
          AS claimed_age_p95_ms
      FROM job_run
      WHERE status IN ('pending','running')
      GROUP BY pool
      ORDER BY pool
    `);

    const rows = (result as { rows?: unknown[] }).rows ?? (result as unknown as unknown[]);
    return (rows as {
      name: string;
      pending: number;
      running: number;
      claimed_age_p95_ms: number | null;
    }[]).map((r) => ({
      name: r.name,
      pending: r.pending,
      running: r.running,
      claimed_age_p95_ms: r.claimed_age_p95_ms,
    }));
  }

  /**
   * Per-integration recent sync_runs, up to N per group. Uses a LATERAL
   * subquery — cheap at our scale (tens of integrations) and avoids
   * running N+1 queries from the service.
   */
  private async recentSyncRunsPerIntegration(
    perGroup: number,
  ): Promise<SyncRunSnapshot[]> {
    const result = await this.db.execute(sql`
      SELECT r.id, r.integration_id, r.provider, r.direction, r.entity_type,
             r.status, r.records_found, r.records_processed, r.duration_ms,
             r.error, r.started_at, r.completed_at
      FROM (
        SELECT DISTINCT integration_id FROM sync_runs
      ) i
      CROSS JOIN LATERAL (
        SELECT * FROM sync_runs s
        WHERE s.integration_id IS NOT DISTINCT FROM i.integration_id
        ORDER BY s.started_at DESC
        LIMIT ${perGroup}
      ) r
      ORDER BY r.integration_id, r.started_at DESC
    `);

    const rows = (result as { rows?: unknown[] }).rows ?? (result as unknown as unknown[]);
    return (rows as {
      id: string;
      integration_id: string | null;
      provider: string;
      direction: string;
      entity_type: string | null;
      status: string;
      records_found: number;
      records_processed: number;
      duration_ms: number | null;
      error: string | null;
      started_at: Date;
      completed_at: Date | null;
    }[]).map((r) => ({
      id: r.id,
      integrationId: r.integration_id,
      provider: r.provider,
      direction: r.direction,
      entityType: r.entity_type,
      status: r.status,
      recordsFound: r.records_found,
      recordsProcessed: r.records_processed,
      durationMs: r.duration_ms,
      error: r.error,
      startedAt: r.started_at,
      completedAt: r.completed_at,
    }));
  }

  /** Count of bridge_delivery rows grouped by status over the last 24h. */
  private async bridgeLast24hHistogram(): Promise<Record<string, number>> {
    const result = await this.db.execute(sql`
      SELECT status, COUNT(*)::int AS count
      FROM bridge_delivery
      WHERE attempted_at > now() - interval '24 hours'
      GROUP BY status
    `);

    const rows = (result as { rows?: unknown[] }).rows ?? (result as unknown as unknown[]);
    const hist: Record<string, number> = {};
    for (const r of rows as { status: string; count: number }[]) {
      hist[r.status] = r.count;
    }
    return hist;
  }

  private async recentBridgeFailures(limit: number): Promise<BridgeFailure[]> {
    const rows = await this.db
      .select({
        id: bridgeDelivery.id,
        eventId: bridgeDelivery.eventId,
        triggerId: bridgeDelivery.triggerId,
        eventType: domainEvents.type,
        skipReason: bridgeDelivery.skipReason,
        error: bridgeDelivery.error,
        attemptedAt: bridgeDelivery.attemptedAt,
      })
      .from(bridgeDelivery)
      .innerJoin(domainEvents, eq(bridgeDelivery.eventId, domainEvents.id))
      .where(sql`${bridgeDelivery.status} IN ('failed','skipped')`)
      .orderBy(desc(bridgeDelivery.attemptedAt))
      .limit(limit);

    return rows.map((r) => ({
      id: r.id,
      eventId: r.eventId,
      triggerId: r.triggerId,
      eventType: r.eventType,
      skipReason: r.skipReason,
      error: r.error as Record<string, unknown> | null,
      attemptedAt: r.attemptedAt,
    }));
  }

  private async recentFailedJobs(limit: number): Promise<FailedJobSnapshot[]> {
    const rows = await this.db
      .select({
        id: jobRuns.id,
        jobType: jobRuns.jobType,
        pool: jobRuns.pool,
        status: jobRuns.status,
        error: jobRuns.error,
        startedAt: jobRuns.startedAt,
        finishedAt: jobRuns.finishedAt,
        attempts: jobRuns.attempts,
      })
      .from(jobRuns)
      .where(sql`${jobRuns.status} = 'failed'`)
      .orderBy(desc(jobRuns.finishedAt))
      .limit(limit);

    return rows.map((r) => ({
      id: r.id,
      jobType: r.jobType,
      pool: r.pool,
      status: r.status,
      error: r.error,
      startedAt: r.startedAt,
      finishedAt: r.finishedAt,
      attempts: r.attempts,
    }));
  }

  /**
   * Cursor state per subscription. `sync_subscriptions` owns cursors
   * (PostgresCursorStore writes here). One row per (integration, adapter,
   * domain) — aligns with the `{integrationId, entity, lastCursor,
   * lastSyncAt}` handoff shape by exposing `adapter` + `domain`.
   */
  private async cursorSnapshots(): Promise<CursorSnapshot[]> {
    const rows = await this.db
      .select({
        id: sync_subscriptions.id,
        integrationId: sync_subscriptions.integrationId,
        adapter: sync_subscriptions.adapter,
        domain: sync_subscriptions.domain,
        cursor: sync_subscriptions.cursor,
        lastSyncAt: sync_subscriptions.lastSyncAt,
      })
      .from(sync_subscriptions)
      .where(eq(sync_subscriptions.enabled, true))
      .orderBy(sync_subscriptions.integrationId, sync_subscriptions.domain);

    return rows.map((r) => ({
      subscriptionId: r.id,
      integrationId: r.integrationId,
      adapter: r.adapter,
      domain: r.domain,
      lastCursor: r.cursor,
      lastSyncAt: r.lastSyncAt,
    }));
  }
}
