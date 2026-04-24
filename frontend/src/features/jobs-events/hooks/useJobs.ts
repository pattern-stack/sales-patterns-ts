import { useQuery } from "@tanstack/react-query";
import { listJobs } from "../api/jobs";
import type { JobsListQuery } from "../types-jobs";

export function useJobs(args: JobsListQuery = {}) {
  return useQuery({
    queryKey: ["observability", "jobs", args],
    queryFn: () => listJobs(args),
    refetchInterval: 3000,
    refetchIntervalInBackground: false,
    staleTime: 1500,
  });
}
