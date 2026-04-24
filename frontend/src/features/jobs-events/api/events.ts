/**
 * Thin typed axios wrapper for `GET /api/observability/events`.
 *
 * Codegen `frontend: false` in `codegen.config.yaml` — regen isn't wired
 * to produce a frontend client. Until it is, this hand-written shim is
 * the source. Shape mirrors `src/shared/observability/dto/event-view.dto.ts`
 * on the backend (see `../types.ts` for the sync contract).
 */
import axios from "axios";
import {
  EventsListResponseSchema,
  type EventsListQuery,
  type EventsListResponse,
} from "../types";

function toParams(q: EventsListQuery): Record<string, string | number> {
  const out: Record<string, string | number> = {};
  if (q.rootRunId) out.rootRunId = q.rootRunId;
  if (q.poolId) out.poolId = q.poolId;
  if (q.direction) out.direction = q.direction;
  if (q.since) out.since = q.since;
  if (q.cursor) out.cursor = q.cursor;
  if (q.limit !== undefined) out.limit = q.limit;
  return out;
}

export async function listEvents(
  q: EventsListQuery = {},
): Promise<EventsListResponse> {
  const response = await axios.get("/api/observability/events", {
    params: toParams(q),
  });
  return EventsListResponseSchema.parse(response.data);
}
