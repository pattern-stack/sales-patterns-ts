import { useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { Skeleton } from "@pattern-stack/frontend-patterns";
import { POOL_IDS, type PoolId } from "../atoms/pool-tokens";
import { PoolChip } from "../atoms/PoolChip";
import { T } from "../atoms/tokens";
import { useJobs } from "../features/jobs-events/hooks/useJobs";
import type { JobRunView } from "../features/jobs-events/types-jobs";

export interface OverviewGanttProps {
  sinceISO: string;
}

interface Block {
  id: string;
  pool: PoolId;
  startedAt: number;
  finishedAt: number;
  status: JobRunView["status"];
}

function isPoolId(v: string): v is PoolId {
  return POOL_IDS.includes(v as PoolId);
}

function jobToBlock(
  j: JobRunView,
  windowStart: number,
  windowEnd: number,
): Block | null {
  if (!isPoolId(j.pool)) return null;
  const rawStart = j.startedAt
    ? new Date(j.startedAt).getTime()
    : new Date(j.createdAt).getTime();
  const rawEnd = j.finishedAt ? new Date(j.finishedAt).getTime() : windowEnd;
  const start = Math.max(rawStart, windowStart);
  const end = Math.min(Math.max(rawEnd, start + 5_000), windowEnd);
  if (end <= windowStart || start >= windowEnd) return null;
  return {
    id: j.id,
    pool: j.pool,
    startedAt: start,
    finishedAt: end,
    status: j.status,
  };
}

function blockStyle(
  b: Block,
  windowStart: number,
  windowEnd: number,
): { left: string; width: string } {
  const span = windowEnd - windowStart;
  const leftPct = ((b.startedAt - windowStart) / span) * 100;
  const widthPct = Math.max(
    0.5,
    ((b.finishedAt - b.startedAt) / span) * 100,
  );
  return {
    left: `${leftPct.toFixed(3)}%`,
    width: `${widthPct.toFixed(3)}%`,
  };
}

/** Map job status → domain status CSS variable name */
function statusBgVar(status: JobRunView["status"]): string {
  switch (status) {
    case "running":
      return "--status-running";
    case "completed":
      return "--status-completed";
    case "failed":
    case "timed_out":
      return "--status-failed";
    case "canceled":
      return "--status-canceled";
    case "pending":
    default:
      return "--status-pending";
  }
}

export function OverviewGantt({ sinceISO }: OverviewGanttProps) {
  const navigate = useNavigate();
  const jobsQuery = useJobs({ since: sinceISO, limit: 500 });

  const windowStart = new Date(sinceISO).getTime();
  const windowEnd = Date.now();

  const byPool = useMemo(() => {
    const out: Record<PoolId, Block[]> = {
      events_inbound: [],
      events_change: [],
      events_outbound: [],
      interactive: [],
      batch: [],
      onboarding: [],
      billing: [],
      crm_sync: [],
    };
    for (const j of jobsQuery.data?.items ?? []) {
      const b = jobToBlock(j, windowStart, windowEnd);
      if (b) out[b.pool].push(b);
    }
    return out;
  }, [jobsQuery.data, windowStart, windowEnd]);

  if (jobsQuery.isLoading && !jobsQuery.data) {
    return (
      <div data-testid="overview-gantt-loading" className="space-y-2">
        {POOL_IDS.map((p) => (
          <Skeleton key={p} className="h-10 w-full" />
        ))}
      </div>
    );
  }

  return (
    <div
      data-testid="overview-gantt"
      style={{
        display: "flex",
        flexDirection: "column",
        gap: "var(--space-2)",
        borderRadius: T.radius.lg,
        border: "1px solid hsl(var(--border))",
        background: "hsl(var(--card))",
        padding: "var(--space-4)",
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          fontFamily: T.font.mono,
          fontSize: T.fz.micro,
          color: "hsl(var(--muted-foreground))",
        }}
      >
        <span>Last hour · per-pool job runs</span>
        <span>
          {new Date(windowStart).toLocaleTimeString()} →{" "}
          {new Date(windowEnd).toLocaleTimeString()}
        </span>
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-1)" }}>
        {POOL_IDS.map((pool) => {
          const blocks = byPool[pool];
          const empty = blocks.length === 0;
          return (
            <div
              key={pool}
              data-testid="gantt-lane"
              data-pool={pool}
              style={{
                display: "flex",
                alignItems: "center",
                gap: "var(--space-2)",
                opacity: empty ? 0.6 : 1,
              }}
            >
              {/* Lane label — PoolChip handles icon + Lock-only for reserved pools */}
              <div
                style={{
                  width: "var(--row-pad-x, 140px)",
                  minWidth: "140px",
                  flexShrink: 0,
                }}
              >
                <PoolChip pool={pool} size="sm" />
              </div>
              {/* Timeline track */}
              <div
                style={{
                  flex: 1,
                  position: "relative",
                  height: T.density.rowH,
                  borderRadius: T.radius.sm,
                  border: `1px ${empty ? "dashed" : "solid"} hsl(var(--border) / ${empty ? "1" : "0.4"})`,
                  background: empty
                    ? "hsl(var(--muted) / 0.3)"
                    : "hsl(var(--muted))",
                }}
              >
                {blocks.map((b) => {
                  const { left, width } = blockStyle(b, windowStart, windowEnd);
                  const cssVar = statusBgVar(b.status);
                  return (
                    <button
                      type="button"
                      key={b.id}
                      onClick={() => navigate(`/jobs?focus=${b.id}`)}
                      data-testid="gantt-block"
                      data-run-id={b.id}
                      title={`${b.pool} · ${b.status}`}
                      style={{
                        position: "absolute",
                        top: "4px",
                        bottom: "4px",
                        borderRadius: T.radius.sm,
                        left,
                        width,
                        backgroundColor: `hsl(var(${cssVar}))`,
                        cursor: "pointer",
                        border: "none",
                        padding: 0,
                        outline: "none",
                        // pulse animation for running jobs
                        animation:
                          b.status === "running"
                            ? `pulseDot 1.8s ease-in-out infinite`
                            : undefined,
                      }}
                      className="focus-visible:ring-2 focus-visible:ring-ring"
                    />
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
