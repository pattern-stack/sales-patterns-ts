/**
 * ObservabilityJobsService — list job_runs for the viewer.
 *
 * NOTE: the dealbrain-specific `job_run` is NOT the same entity as the
 * generated `Job` collection under `frontend/src/generated/collections/job.ts`
 * (that one is codegen-patterns' build-orchestration Job — fields like
 * `repo_url`, `issue_number`, `current_phase`). A3 deliberately adds a new
 * backend endpoint rather than wrapping the generated collection.
 *
 * Correlation primitive lives on the first-class `root_run_id` column —
 * no jsonb extraction on this side, just `eq(jobRuns.rootRunId, $1)`.
 */
import { Inject, Injectable } from '@nestjs/common';
import { and, desc, eq, gte, lt } from 'drizzle-orm';
import { DRIZZLE } from '@shared/constants/tokens';
import type { DrizzleClient } from '@shared/types/drizzle';
import { jobRuns } from '@shared/subsystems/jobs/job-orchestration.schema';
import type {
  JobRunView,
  JobsListQuery,
  JobsListResponse,
} from './dto/job-run-view.dto';

@Injectable()
export class ObservabilityJobsService {
  constructor(@Inject(DRIZZLE) private readonly db: DrizzleClient) {}

  async list(q: JobsListQuery): Promise<JobsListResponse> {
    const since = q.since
      ? new Date(q.since)
      : new Date(Date.now() - 60 * 60 * 1000);
    const cursor = q.cursor ? new Date(q.cursor) : null;

    const conditions = [gte(jobRuns.createdAt, since)];
    if (cursor) conditions.push(lt(jobRuns.createdAt, cursor));
    if (q.poolId) conditions.push(eq(jobRuns.pool, q.poolId));
    if (q.status) conditions.push(eq(jobRuns.status, q.status));

    const rows = await this.db
      .select({
        id: jobRuns.id,
        jobType: jobRuns.jobType,
        pool: jobRuns.pool,
        status: jobRuns.status,
        priority: jobRuns.priority,
        scopeEntityType: jobRuns.scopeEntityType,
        scopeEntityId: jobRuns.scopeEntityId,
        tenantId: jobRuns.tenantId,
        rootRunId: jobRuns.rootRunId,
        parentRunId: jobRuns.parentRunId,
        error: jobRuns.error,
        attempts: jobRuns.attempts,
        triggerSource: jobRuns.triggerSource,
        triggerRef: jobRuns.triggerRef,
        runAt: jobRuns.runAt,
        startedAt: jobRuns.startedAt,
        finishedAt: jobRuns.finishedAt,
        createdAt: jobRuns.createdAt,
      })
      .from(jobRuns)
      .where(and(...conditions))
      .orderBy(desc(jobRuns.createdAt))
      .limit(q.limit);

    const items: JobRunView[] = rows.map((r) => toView(r));

    const lastItem = items[items.length - 1];
    const nextCursor =
      items.length === q.limit && lastItem ? lastItem.createdAt : null;

    return {
      items,
      nextCursor,
      generatedAt: new Date().toISOString(),
    };
  }

  /**
   * List all runs sharing a rootRunId, oldest-first. Consumed by
   * CorrelationsService to build the timeline.
   */
  async findByRootRunId(rootRunId: string): Promise<JobRunView[]> {
    const rows = await this.db
      .select({
        id: jobRuns.id,
        jobType: jobRuns.jobType,
        pool: jobRuns.pool,
        status: jobRuns.status,
        priority: jobRuns.priority,
        scopeEntityType: jobRuns.scopeEntityType,
        scopeEntityId: jobRuns.scopeEntityId,
        tenantId: jobRuns.tenantId,
        rootRunId: jobRuns.rootRunId,
        parentRunId: jobRuns.parentRunId,
        error: jobRuns.error,
        attempts: jobRuns.attempts,
        triggerSource: jobRuns.triggerSource,
        triggerRef: jobRuns.triggerRef,
        runAt: jobRuns.runAt,
        startedAt: jobRuns.startedAt,
        finishedAt: jobRuns.finishedAt,
        createdAt: jobRuns.createdAt,
      })
      .from(jobRuns)
      .where(eq(jobRuns.rootRunId, rootRunId))
      .limit(500);

    return rows.map((r) => toView(r)).sort((a, b) =>
      a.createdAt.localeCompare(b.createdAt),
    );
  }
}

type JobRunRow = {
  id: string;
  jobType: string;
  pool: string;
  status: JobRunView['status'];
  priority: number;
  scopeEntityType: string | null;
  scopeEntityId: string | null;
  tenantId: string | null;
  rootRunId: string;
  parentRunId: string | null;
  error: unknown;
  attempts: number;
  triggerSource: JobRunView['triggerSource'];
  triggerRef: string | null;
  runAt: Date;
  startedAt: Date | null;
  finishedAt: Date | null;
  createdAt: Date;
};

function toView(r: JobRunRow): JobRunView {
  return {
    id: r.id,
    jobType: r.jobType,
    pool: r.pool,
    status: r.status,
    priority: r.priority,
    scopeEntityType: r.scopeEntityType,
    scopeEntityId: r.scopeEntityId,
    tenantId: r.tenantId,
    rootRunId: r.rootRunId,
    parentRunId: r.parentRunId,
    error: r.error,
    attempts: r.attempts,
    triggerSource: r.triggerSource,
    triggerRef: r.triggerRef,
    runAt: r.runAt.toISOString(),
    startedAt: r.startedAt?.toISOString() ?? null,
    finishedAt: r.finishedAt?.toISOString() ?? null,
    durationMs:
      r.startedAt && r.finishedAt
        ? r.finishedAt.getTime() - r.startedAt.getTime()
        : null,
    createdAt: r.createdAt.toISOString(),
  };
}
