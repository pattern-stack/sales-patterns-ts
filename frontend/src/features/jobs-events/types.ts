/**
 * Frontend-side Zod schemas for observability endpoints.
 *
 * KEEP IN SYNC with `src/shared/observability/dto/event-view.dto.ts` on
 * the backend. Drift is caught at CI time via the controller e2e test
 * (backend) + a Playwright contract test (frontend, follow-up). For now,
 * a pinned comment + code review is the contract.
 */
import { z } from "zod";

export const EventViewSchema = z.object({
  id: z.string().uuid(),
  type: z.string(),
  aggregateId: z.string(),
  aggregateType: z.string(),
  pool: z.string().nullable(),
  direction: z.enum(["inbound", "change", "outbound"]).nullable(),
  tenantId: z.string().nullable(),
  rootRunId: z.string().uuid().nullable(),
  source: z.enum(["inbound", "emitted"]).nullable(),
  status: z.string(),
  error: z.string().nullable(),
  payload: z.record(z.unknown()),
  metadata: z.record(z.unknown()).nullable(),
  occurredAt: z.string(),
  processedAt: z.string().nullable(),
});

export type EventView = z.infer<typeof EventViewSchema>;

export const EventsListResponseSchema = z.object({
  items: z.array(EventViewSchema),
  nextCursor: z.string().nullable(),
  generatedAt: z.string(),
});

export type EventsListResponse = z.infer<typeof EventsListResponseSchema>;

export interface EventsListQuery {
  rootRunId?: string;
  poolId?: string;
  direction?: "inbound" | "change" | "outbound";
  since?: string;
  cursor?: string;
  limit?: number;
}
