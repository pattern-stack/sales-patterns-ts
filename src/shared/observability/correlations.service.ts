/**
 * Stitches events + job runs sharing a rootRunId into a chronological
 * timeline. Composes A2's `ObservabilityEventsService` (reuses its
 * `metadata->>'rootRunId'` filter) + A3's `ObservabilityJobsService`
 * (uses first-class `job_runs.root_run_id`).
 *
 * Unknown rootRunId returns 200 with empty arrays — valid UUIDs with no
 * data look identical to valid UUIDs whose data aged out of retention.
 * The drawer renders an empty-state callout in either case.
 */
import { Injectable } from '@nestjs/common';
import { ObservabilityEventsService } from './events.service';
import { ObservabilityJobsService } from './jobs.service';
import type {
  CorrelationResponse,
  TimelineItem,
} from './dto/correlation-view.dto';

@Injectable()
export class CorrelationsService {
  constructor(
    private readonly events: ObservabilityEventsService,
    private readonly jobs: ObservabilityJobsService,
  ) {}

  async getByRootRunId(rootRunId: string): Promise<CorrelationResponse> {
    // Widen the `since` window for correlation queries — we want every
    // event/job that carries the rootRunId regardless of age, so use
    // an epoch-floor `since` rather than the default last-1h.
    const [eventsResult, jobs] = await Promise.all([
      this.events.list({
        rootRunId,
        limit: 500,
        since: new Date(0).toISOString(),
      }),
      this.jobs.findByRootRunId(rootRunId),
    ]);
    const events = eventsResult.items;

    const timeline: TimelineItem[] = [
      ...events.map(
        (e): TimelineItem => ({ kind: 'event', at: e.occurredAt, event: e }),
      ),
      ...jobs.map(
        (j): TimelineItem => ({ kind: 'job', at: j.createdAt, job: j }),
      ),
    ].sort((a, b) => a.at.localeCompare(b.at));

    const summary = {
      events: events.length,
      jobs: jobs.length,
      completed: jobs.filter((j) => j.status === 'completed').length,
      running: jobs.filter((j) => j.status === 'running').length,
      failed: jobs.filter(
        (j) => j.status === 'failed' || j.status === 'timed_out',
      ).length,
    };

    return {
      rootRunId,
      events,
      jobs,
      timeline,
      summary,
      generatedAt: new Date().toISOString(),
    };
  }
}
