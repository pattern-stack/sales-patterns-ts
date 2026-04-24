/**
 * Correlation trace response shape.
 *
 * Joins events (`metadata->>'rootRunId'`) + job runs (`root_run_id`
 * first-class column) for a given rootRunId. Timeline is the merged
 * chronological sequence consumed by the drawer.
 */
import { z } from 'zod';
import { EventViewSchema } from './event-view.dto';
import { JobRunViewSchema } from './job-run-view.dto';

export const TimelineItemSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('event'),
    at: z.string(),
    event: EventViewSchema,
  }),
  z.object({
    kind: z.literal('job'),
    at: z.string(),
    job: JobRunViewSchema,
  }),
]);

export type TimelineItem = z.infer<typeof TimelineItemSchema>;

export const CorrelationResponseSchema = z.object({
  rootRunId: z.string().uuid(),
  events: z.array(EventViewSchema),
  jobs: z.array(JobRunViewSchema),
  timeline: z.array(TimelineItemSchema),
  summary: z.object({
    events: z.number().int(),
    jobs: z.number().int(),
    completed: z.number().int(),
    running: z.number().int(),
    failed: z.number().int(),
  }),
  generatedAt: z.string(),
});

export type CorrelationResponse = z.infer<typeof CorrelationResponseSchema>;
