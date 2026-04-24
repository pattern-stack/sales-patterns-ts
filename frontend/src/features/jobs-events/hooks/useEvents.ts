import { useQuery } from "@tanstack/react-query";
import { listEvents } from "../api/events";
import type { EventsListQuery } from "../types";

export function useEvents(args: EventsListQuery = {}) {
  return useQuery({
    queryKey: ["observability", "events", args],
    queryFn: () => listEvents(args),
    refetchInterval: 3000,
    refetchIntervalInBackground: false,
    staleTime: 1500,
  });
}
