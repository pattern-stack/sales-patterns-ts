/**
 * Frontend-side Zod schemas for jobs + correlations.
 *
 * KEEP IN SYNC with:
 *   - src/shared/observability/dto/job-run-view.dto.ts
 *   - src/shared/observability/dto/correlation-view.dto.ts
 */
import { z } from "zod";
import { EventViewSchema } from "./types";

export const JobRunViewSchema = z.object({
  id: z.string().uuid(),
  jobType: z.string(),
  pool: z.string(),
  status: z.enum([
    "pending",
    "running",
    "waiting",
    "completed",
    "failed",
    "timed_out",
    "canceled",
  ]),
  priority: z.number().int(),
  scopeEntityType: z.string().nullable(),
  scopeEntityId: z.string().nullable(),
  tenantId: z.string().nullable(),
  rootRunId: z.string().uuid(),
  parentRunId: z.string().uuid().nullable(),
  error: z.unknown().nullable(),
  attempts: z.number().int(),
  triggerSource: z.enum(["manual", "schedule", "event", "parent"]),
  triggerRef: z.string().nullable(),
  runAt: z.string(),
  startedAt: z.string().nullable(),
  finishedAt: z.string().nullable(),
  durationMs: z.number().int().nullable(),
  createdAt: z.string(),
});

export type JobRunView = z.infer<typeof JobRunViewSchema>;
export type JobRunStatus = JobRunView["status"];

export const JobsListResponseSchema = z.object({
  items: z.array(JobRunViewSchema),
  nextCursor: z.string().nullable(),
  generatedAt: z.string(),
});

export type JobsListResponse = z.infer<typeof JobsListResponseSchema>;

export interface JobsListQuery {
  poolId?: string;
  status?: JobRunStatus;
  since?: string;
  cursor?: string;
  limit?: number;
}

export const TimelineItemSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("event"),
    at: z.string(),
    event: EventViewSchema,
  }),
  z.object({
    kind: z.literal("job"),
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
