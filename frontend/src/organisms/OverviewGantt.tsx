import { useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { cn, Skeleton } from "@pattern-stack/frontend-patterns";
import { POOL_TOKENS, POOL_IDS, type PoolId } from "../atoms";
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
      className="flex flex-col gap-2 rounded-lg border border-border bg-card p-4"
    >
      <div className="flex items-center justify-between text-xs text-muted-foreground">
        <span>Last hour · per-pool job runs</span>
        <span className="font-mono">
          {new Date(windowStart).toLocaleTimeString()} →{" "}
          {new Date(windowEnd).toLocaleTimeString()}
        </span>
      </div>
      <div className="flex flex-col gap-1">
        {POOL_IDS.map((pool) => {
          const blocks = byPool[pool];
          const empty = blocks.length === 0;
          return (
            <div
              key={pool}
              data-testid="gantt-lane"
              data-pool={pool}
              className={cn(
                "flex items-center gap-2",
                empty && "opacity-60",
              )}
            >
              <div className="w-32 text-xs text-muted-foreground shrink-0 flex items-center gap-1.5">
                {(() => {
                  const Icon = POOL_TOKENS[pool].icon;
                  return <Icon size={12} aria-hidden className="text-foreground/70 shrink-0" />;
                })()}
                <span>{POOL_TOKENS[pool].label}</span>
              </div>
              <div
                className={cn(
                  "flex-1 relative h-8 rounded border",
                  empty
                    ? "bg-muted/30 border-dashed border-border"
                    : "bg-muted border-border/40",
                )}
              >
                {blocks.map((b) => {
                  const { left, width } = blockStyle(b, windowStart, windowEnd);
                  return (
                    <button
                      type="button"
                      key={b.id}
                      onClick={() => navigate(`/jobs?focus=${b.id}`)}
                      data-testid="gantt-block"
                      data-run-id={b.id}
                      title={`${b.pool} · ${b.status}`}
                      className={cn(
                        "absolute inset-y-1 rounded-sm",
                        "focus:outline-none focus:ring-2 focus:ring-ring",
                        b.status === "running"
                          ? "bg-primary/70 hover:bg-primary animate-pulse"
                          : b.status === "failed" || b.status === "timed_out"
                            ? "bg-destructive/70 hover:bg-destructive"
                            : b.status === "completed"
                              ? "bg-primary hover:bg-primary/90"
                              : "bg-muted-foreground/40 hover:bg-muted-foreground/60",
                      )}
                      style={{ left, width }}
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
