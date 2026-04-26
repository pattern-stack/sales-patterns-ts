/**
 * StackStatusService — HTTP-shape composer for GET /dev/status.
 *
 * Post-Phase 2 (#195): all SQL is gone. This service is now a thin
 * projector — it calls the upstream `IObservability` (from
 * `@pattern-stack/codegen`) for the five core reads and shapes the
 * response object that the `/dev/status` controller returns.
 *
 * The "last-5-per-integration" sync-run fan-out is the one shape that
 * doesn't map 1:1 to the core contract's `getRecentSyncRuns(limit,
 * integrationId?)` — it requires one call per integration. We
 * materialise the integration list from `getCursors()` (same source of
 * truth for active integrations) and parallelise the per-integration
 * fetches. Cheap at our scale (tens of integrations).
 *
 * See docs/handoff-observability-extraction.md for the Stage 3 extraction
 * trigger that produced the upstream subsystem.
 *
 * NOTE: `SyncRunSummary` was slimmed in upstream 0.5.0-rc.1 (removed
 * `adapter`, `direction`, `domain`, `recordsFound`, `durationMs`, `error`).
 * The local `SyncRunSnapshot` shape is preserved for API stability; missing
 * fields are defaulted to null/0. Follow-up: align response shape with
 * upstream protocol or enrich upstream SyncRunSummary.
 */
import { Inject, Injectable } from '@nestjs/common';
import {
  OBSERVABILITY,
  type IObservability,
  type SyncRunSummary,
  type StatusHistogram,
  type JobRunFailure,
  type CursorSnapshot,
  type PoolStatusCount,
} from '@pattern-stack/codegen/runtime/subsystems/observability/index';

export interface PoolSnapshot {
  pool: string;
  status: string;
  count: number;
}

export interface SyncRunSnapshot {
  id: string;
  integrationId: string;
  status: string;
  recordsProcessed: number;
  startedAt: Date;
  completedAt: Date | null;
}

export interface FailedJobSnapshot {
  runId: string;
  jobType: string;
  pool: string;
  errorMessage: string | null;
  failedAt: Date;
  attempts: number;
}

export interface CursorResponse {
  subscriptionId: string;
  integrationId: string;
  adapter: string;
  domain: string;
  cursor: unknown;
  lastSyncAt: Date | null;
}

export interface StackStatus {
  generatedAt: string;
  pools: PoolSnapshot[];
  sync_runs: { last_5_per_integration: SyncRunSnapshot[] };
  bridge: {
    last_24h_status_histogram: StatusHistogram;
  };
  jobs: { last_5_failed: FailedJobSnapshot[] };
  cursors: CursorResponse[];
}

@Injectable()
export class StackStatusService {
  constructor(
    @Inject(OBSERVABILITY) private readonly obs: IObservability,
  ) {}

  async snapshot(): Promise<StackStatus> {
    // Run the independent reads in parallel. Sync-runs fan-out is chained
    // off the cursor set (same source of truth for active integrations),
    // so it runs after getCursors resolves.
    const [pools, bridgeHist, failedJobs, cursors] = await Promise.all([
      this.obs.getPoolDepths(),
      this.obs.getBridgeDeliveryHistogram(24),
      this.obs.getRecentFailedJobs(5),
      this.obs.getCursors(),
    ]);

    const syncRuns = await this.recentSyncRunsPerIntegration(cursors, 5);

    return {
      generatedAt: new Date().toISOString(),
      pools: pools.map(mapPool),
      sync_runs: { last_5_per_integration: syncRuns },
      bridge: { last_24h_status_histogram: bridgeHist },
      jobs: { last_5_failed: failedJobs.map(mapFailedJob) },
      cursors: cursors.map(mapCursor),
    };
  }

  /**
   * Fan-out: the last N runs for each distinct integration present in the
   * cursor set. Cheap at our scale (tens of integrations). If an
   * integration has no cursor (edge case: manually triggered run against
   * a subscription that's been disabled), it's omitted here — operators
   * can still see it in the jobs panel.
   */
  private async recentSyncRunsPerIntegration(
    cursors: CursorSnapshot[],
    perGroup: number,
  ): Promise<SyncRunSnapshot[]> {
    const integrations = new Set(cursors.map((c) => c.integrationId));
    const perIntegrationRuns = await Promise.all(
      Array.from(integrations).map((id) =>
        this.obs.getRecentSyncRuns(perGroup, id),
      ),
    );
    return perIntegrationRuns.flat().map(mapSyncRun);
  }
}

// ─── Response shape mappers ──────────────────────────────────────────────

function mapPool(p: PoolStatusCount): PoolSnapshot {
  return {
    pool: p.pool,
    status: p.status,
    count: p.count,
  };
}

function mapSyncRun(r: SyncRunSummary): SyncRunSnapshot {
  return {
    id: r.id,
    integrationId: r.integrationId,
    status: r.status,
    recordsProcessed: r.recordsProcessed,
    startedAt: r.startedAt,
    completedAt: r.completedAt,
  };
}

function mapFailedJob(j: JobRunFailure): FailedJobSnapshot {
  return {
    runId: j.runId,
    jobType: j.jobType,
    pool: j.pool,
    errorMessage: j.errorMessage,
    failedAt: j.failedAt,
    attempts: j.attempts,
  };
}

function mapCursor(c: CursorSnapshot): CursorResponse {
  return {
    subscriptionId: c.subscriptionId,
    integrationId: c.integrationId,
    adapter: c.adapter,
    domain: c.domain,
    cursor: c.cursor,
    lastSyncAt: c.lastSyncAt,
  };
}
