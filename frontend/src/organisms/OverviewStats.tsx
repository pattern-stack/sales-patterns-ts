import { useMemo } from "react";
import { StatCard } from "../molecules";
import { useEvents } from "../features/jobs-events/hooks/useEvents";
import { useJobs } from "../features/jobs-events/hooks/useJobs";
import type { JobRunView } from "../features/jobs-events/types-jobs";

export interface OverviewStatsProps {
  sinceISO: string;
}

interface Stats {
  jobsPerHour: number;
  errorRatePct: number;
  p95DurationMs: number | null;
  activeCorrelations: number;
}

function p95(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.ceil(sorted.length * 0.95) - 1;
  return sorted[Math.max(0, Math.min(idx, sorted.length - 1))] ?? null;
}

function computeStats(jobs: JobRunView[], windowMs: number): Stats {
  const windowHours = Math.max(windowMs / 3_600_000, 1 / 60);
  const jobsPerHour = jobs.length / windowHours;
  const terminal = jobs.filter((j) =>
    ["completed", "failed", "timed_out", "canceled"].includes(j.status),
  );
  const failed = terminal.filter(
    (j) => j.status === "failed" || j.status === "timed_out",
  ).length;
  const errorRatePct = terminal.length
    ? (failed / terminal.length) * 100
    : 0;
  const durations = jobs
    .map((j) => j.durationMs)
    .filter((d): d is number => d !== null && d !== undefined);
  const p95DurationMs = p95(durations);
  const rootIds = new Set<string>();
  for (const j of jobs) {
    if (j.status === "running" || j.status === "pending") {
      rootIds.add(j.rootRunId);
    }
  }
  return {
    jobsPerHour,
    errorRatePct,
    p95DurationMs,
    activeCorrelations: rootIds.size,
  };
}

function formatDuration(ms: number | null): string {
  if (ms === null) return "—";
  if (ms < 1000) return `${Math.round(ms)}ms`;
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)}s`;
  return `${Math.round(ms / 60_000)}m`;
}

export function OverviewStats({ sinceISO }: OverviewStatsProps) {
  const jobsQuery = useJobs({ since: sinceISO, limit: 500 });
  const eventsQuery = useEvents({ since: sinceISO, limit: 500 });

  const windowMs = Date.now() - new Date(sinceISO).getTime();
  const stats = useMemo(
    () => computeStats(jobsQuery.data?.items ?? [], windowMs),
    [jobsQuery.data, windowMs],
  );

  const loading = jobsQuery.isLoading;
  const eventsPerHour = eventsQuery.data
    ? eventsQuery.data.items.length / Math.max(windowMs / 3_600_000, 1 / 60)
    : 0;

  return (
    <div
      data-testid="overview-stats"
      className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4"
    >
      <StatCard
        label="Jobs / hour"
        value={stats.jobsPerHour.toFixed(1)}
        sublabel={`${eventsPerHour.toFixed(0)} events / hr`}
        tone="positive"
        loading={loading}
      />
      <StatCard
        label="Error rate"
        value={`${stats.errorRatePct.toFixed(1)}%`}
        sublabel="of terminal jobs"
        tone={stats.errorRatePct > 5 ? "destructive" : "default"}
        loading={loading}
      />
      <StatCard
        label="p95 duration"
        value={formatDuration(stats.p95DurationMs)}
        sublabel="completed jobs"
        loading={loading}
      />
      <StatCard
        label="Active correlations"
        value={stats.activeCorrelations}
        sublabel="running or pending"
        tone="positive"
        loading={loading}
      />
    </div>
  );
}

export { computeStats, formatDuration };
