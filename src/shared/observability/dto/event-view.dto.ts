/**
 * EventView — HTTP shape for observability events.
 *
 * Shape is intentionally flatter than the raw `domain_events` row:
 *   - `rootRunId` is extracted from `metadata.rootRunId` (upstream
 *     codegen-patterns correlation primitive; see parent spec §3).
 *   - `source` reflects `metadata.source` when present ("inbound" |
 *     "emitted") — helps the UI distinguish ingested vs published events.
 *   - `occurredAt` / `processedAt` serialize as ISO strings.
 */
import { z } from 'zod';

export const EventViewSchema = z.object({
  id: z.string().uuid(),
  type: z.string(),
  aggregateId: z.string(),
  aggregateType: z.string(),
  pool: z.string().nullable(),
  direction: z.enum(['inbound', 'change', 'outbound']).nullable(),
  tenantId: z.string().nullable(),
  rootRunId: z.string().uuid().nullable(),
  source: z.enum(['inbound', 'emitted']).nullable(),
  status: z.string(),
  error: z.string().nullable(),
  payload: z.record(z.unknown()),
  metadata: z.record(z.unknown()).nullable(),
  occurredAt: z.string(),
  processedAt: z.string().nullable(),
});

export type EventView = z.infer<typeof EventViewSchema>;

export const EventsListQuerySchema = z.object({
  rootRunId: z.string().uuid().optional(),
  poolId: z.string().optional(),
  direction: z.enum(['inbound', 'change', 'outbound']).optional(),
  since: z.string().datetime().optional(),
  cursor: z.string().datetime().optional(),
  limit: z.coerce.number().int().min(1).max(500).default(100),
});

export type EventsListQuery = z.infer<typeof EventsListQuerySchema>;

export const EventsListResponseSchema = z.object({
  items: z.array(EventViewSchema),
  nextCursor: z.string().nullable(),
  generatedAt: z.string(),
});

export type EventsListResponse = z.infer<typeof EventsListResponseSchema>;
