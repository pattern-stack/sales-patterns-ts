import axios from "axios";
import {
  CorrelationResponseSchema,
  type CorrelationResponse,
} from "../types-jobs";

export async function getCorrelationByRootRunId(
  rootRunId: string,
): Promise<CorrelationResponse> {
  const response = await axios.get(
    `/api/observability/correlations/${rootRunId}`,
  );
  return CorrelationResponseSchema.parse(response.data);
}
