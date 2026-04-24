import { useQuery } from "@tanstack/react-query";
import { getCorrelationByRootRunId } from "../api/correlations";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function useCorrelation(rootRunId: string | null) {
  const isValid = !!rootRunId && UUID_RE.test(rootRunId);
  return useQuery({
    queryKey: ["observability", "correlations", rootRunId],
    queryFn: () => getCorrelationByRootRunId(rootRunId as string),
    enabled: isValid,
    refetchInterval: 3000,
    refetchIntervalInBackground: false,
    staleTime: 1500,
  });
}
