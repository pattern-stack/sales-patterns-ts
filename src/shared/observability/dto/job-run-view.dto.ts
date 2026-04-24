/**
 * JobRunView — HTTP shape for `job_runs` rows.
 *
 * NOTE: `jobVersion` column exists on the table but is intentionally
 * omitted here — the viewer doesn't use it. The service MUST NOT
 * `select *` and leak it unmapped.
 */
import { z } from 'zod';

export const JobRunViewSchema = z.object({
  id: z.string().uuid(),
  jobType: z.string(),
  pool: z.string(),
  status: z.enum([
    'pending',
    'running',
    'waiting',
    'completed',
    'failed',
    'timed_out',
    'canceled',
  ]),
  priority: z.number().int(),
  scopeEntityType: z.string().nullable(),
  scopeEntityId: z.string().nullable(),
  tenantId: z.string().nullable(),
  rootRunId: z.string().uuid(),
  parentRunId: z.string().uuid().nullable(),
  error: z.unknown().nullable(),
  attempts: z.number().int(),
  triggerSource: z.enum(['manual', 'schedule', 'event', 'parent']),
  triggerRef: z.string().nullable(),
  runAt: z.string(),
  startedAt: z.string().nullable(),
  finishedAt: z.string().nullable(),
  durationMs: z.number().int().nullable(),
  createdAt: z.string(),
});

export type JobRunView = z.infer<typeof JobRunViewSchema>;

export const JobsListQuerySchema = z.object({
  poolId: z.string().optional(),
  status: z
    .enum([
      'pending',
      'running',
      'waiting',
      'completed',
      'failed',
      'timed_out',
      'canceled',
    ])
    .optional(),
  since: z.string().datetime().optional(),
  cursor: z.string().datetime().optional(),
  limit: z.coerce.number().int().min(1).max(500).default(100),
});

export type JobsListQuery = z.infer<typeof JobsListQuerySchema>;

export const JobsListResponseSchema = z.object({
  items: z.array(JobRunViewSchema),
  nextCursor: z.string().nullable(),
  generatedAt: z.string(),
});

export type JobsListResponse = z.infer<typeof JobsListResponseSchema>;
