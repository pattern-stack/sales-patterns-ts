import axios from "axios";
import {
  JobsListResponseSchema,
  type JobsListQuery,
  type JobsListResponse,
} from "../types-jobs";

function toParams(q: JobsListQuery): Record<string, string | number> {
  const out: Record<string, string | number> = {};
  if (q.poolId) out.poolId = q.poolId;
  if (q.status) out.status = q.status;
  if (q.since) out.since = q.since;
  if (q.cursor) out.cursor = q.cursor;
  if (q.limit !== undefined) out.limit = q.limit;
  return out;
}

export async function listJobs(
  q: JobsListQuery = {},
): Promise<JobsListResponse> {
  const response = await axios.get("/api/observability/jobs", {
    params: toParams(q),
  });
  return JobsListResponseSchema.parse(response.data);
}
