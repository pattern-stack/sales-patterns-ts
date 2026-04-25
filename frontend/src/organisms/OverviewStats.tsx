import { useMemo } from "react";
import { Card } from "../atoms/Card";
import { T } from "../atoms/tokens";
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

interface StatCellProps {
  label: string;
  value: string | number;
  unit?: string;
  loading?: boolean;
}

function StatCell({ label, value, unit, loading }: StatCellProps) {
  return (
    <Card>
      <div
        style={{
          fontFamily: T.font.mono,
          fontSize: T.fz.micro,
          color: "hsl(var(--muted-foreground))",
          textTransform: "uppercase",
          letterSpacing: 0.6,
        }}
      >
        {label}
      </div>
      <div
        style={{
          fontFamily: T.font.serif,
          fontSize: T.fz.hero,
          color: "hsl(var(--foreground))",
          lineHeight: 1.1,
          marginTop: "var(--space-2)",
          opacity: loading ? 0.4 : 1,
        }}
      >
        {loading ? "…" : value}
      </div>
      {unit && (
        <div
          style={{
            fontFamily: T.font.mono,
            fontSize: T.fz.tiny,
            color: "hsl(var(--muted-foreground))",
            marginTop: "var(--space-1)",
          }}
        >
          {unit}
        </div>
      )}
    </Card>
  );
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

  // NOTE(phase-4): Sparkline NOT used here — no time-series data available without
  // backend changes (time-bin aggregation endpoint). Flagged as follow-up.

  return (
    <div
      data-testid="overview-stats"
      style={{
        display: "grid",
        gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
        gap: "var(--space-4)",
      }}
    >
      <StatCell
        label="Jobs / hour"
        value={stats.jobsPerHour.toFixed(1)}
        unit={`${eventsPerHour.toFixed(0)} events / hr`}
        loading={loading}
      />
      <StatCell
        label="Error rate"
        value={`${stats.errorRatePct.toFixed(1)}%`}
        unit="of terminal jobs"
        loading={loading}
      />
      <StatCell
        label="p95 duration"
        value={formatDuration(stats.p95DurationMs)}
        unit="completed jobs"
        loading={loading}
      />
      <StatCell
        label="Active correlations"
        value={stats.activeCorrelations}
        unit="running or pending"
        loading={loading}
      />
    </div>
  );
}

export { computeStats, formatDuration };
