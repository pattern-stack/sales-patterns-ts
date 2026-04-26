import { useEffect, useRef } from "react";
import { Skeleton } from "@pattern-stack/frontend-patterns";
import {
  Duration,
  EmptyCell,
  ID,
  PoolChip,
  Row,
  StatusBadge,
  Timestamp,
  POOL_IDS,
  type PoolId,
} from "../atoms";
import type { JobRunView } from "../features/jobs-events/types-jobs";

const POOL_IDS_SET = new Set<string>(POOL_IDS);

function isPoolId(v: string): v is PoolId {
  return POOL_IDS_SET.has(v);
}

/** Full grid: When · Handler · Status · Pool · Scope · Correlation · Duration · Attempts */
const GRID_FULL =
  "150px minmax(180px, 260px) 90px 110px minmax(160px, 1fr) 110px 80px 60px";
/** Narrow grid (drawer open): drop Attempts */
const GRID_NARROW =
  "140px minmax(160px, 220px) 80px 90px minmax(140px, 1fr) 100px 70px";

export interface JobsTableProps {
  items: JobRunView[];
  focusId?: string;
  loading?: boolean;
  error?: Error | null;
  onSelectCorrelation?: (rootRunId: string) => void;
  onRetry?: () => void;
  /** Narrow mode — drop Attempts column when correlation drawer is open */
  narrow?: boolean;
}

export function JobsTable({
  items,
  focusId,
  loading,
  error,
  onSelectCorrelation,
  onRetry,
  narrow = false,
}: JobsTableProps) {
  const grid = narrow ? GRID_NARROW : GRID_FULL;
  const focusedRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (focusId && focusedRef.current) {
      focusedRef.current.scrollIntoView({ block: "center", behavior: "smooth" });
    }
  }, [focusId]);

  if (error) {
    return (
      <div
        role="alert"
        className="flex flex-col items-start gap-2 p-4 border border-destructive rounded-md text-sm"
      >
        <span className="text-destructive font-medium">Failed to load jobs.</span>
        <span className="text-muted-foreground">{error.message}</span>
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="mt-2 text-primary hover:underline text-xs focus:outline-none focus:ring-2 focus:ring-ring rounded"
          >
            Retry
          </button>
        )}
      </div>
    );
  }

  if (loading && items.length === 0) {
    return (
      <div className="space-y-2" data-testid="jobs-table-loading">
        {Array.from({ length: 10 }).map((_, i) => (
          <Skeleton key={i} className="h-8 w-full" />
        ))}
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div
        data-testid="jobs-table-empty"
        className="flex items-center justify-center min-h-[240px] text-center text-muted-foreground text-sm"
      >
        No jobs match the current filters.
      </div>
    );
  }

  return (
    <div role="table" aria-label="Jobs">
      {/* Column headers */}
      <div
        role="row"
        style={{
          display: "grid",
          gridTemplateColumns: grid,
          padding: "4px var(--row-pad-x)",
          borderLeft: "2px solid transparent",
          gap: "var(--row-pad-x)",
          borderBottom: "1px solid hsl(var(--border))",
        }}
        className="text-xs text-muted-foreground font-medium select-none"
      >
        <span>When</span>
        <span>Handler</span>
        <span>Status</span>
        <span>Pool</span>
        <span>Scope</span>
        <span>Correlation</span>
        <span>Duration</span>
        {!narrow && <span>Attempts</span>}
      </div>

      {/* Data rows */}
      <div role="rowgroup">
        {items.map((item) => {
          const focused = item.id === focusId;
          return (
            <div
              key={item.id}
              ref={focused ? focusedRef : null}
              data-testid="jobs-row"
              data-run-id={item.id}
            >
              <Row
                onClick={() => onSelectCorrelation?.(item.rootRunId)}
                selected={focused}
              >
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: grid,
                    alignItems: "center",
                    width: "100%",
                    gap: "var(--row-pad-x)",
                  }}
                >
                  {/* When */}
                  <div>
                    <Timestamp value={item.createdAt} format="both" />
                  </div>

                  {/* Handler — 1fr, min-w-0 to prevent blowout */}
                  <div className="min-w-0">
                    <ID value={item.jobType} copyable={true} />
                  </div>

                  {/* Status */}
                  <div>
                    <StatusBadge status={item.status} />
                  </div>

                  {/* Pool */}
                  <div>
                    {isPoolId(item.pool)
                      ? <PoolChip pool={item.pool} size="sm" />
                      : <EmptyCell />}
                  </div>

                  {/* Scope */}
                  <div className="min-w-0">
                    {item.scopeEntityType && item.scopeEntityId
                      ? <ID value={`${item.scopeEntityType}_${item.scopeEntityId}`} copyable={false} />
                      : <EmptyCell />}
                  </div>

                  {/* Correlation — rootRunId is non-nullable on JobRunView */}
                  <div>
                    <ID value={item.rootRunId} truncate={8} copyable={true} />
                  </div>

                  {/* Duration */}
                  <div>
                    {item.durationMs !== null
                      ? <Duration ms={item.durationMs} />
                      : item.status === "running"
                        ? <span className="font-mono text-xs text-muted-foreground">···</span>
                        : <EmptyCell />}
                  </div>

                  {/* Attempts — hidden in narrow mode */}
                  {!narrow && (
                    <div className="font-mono text-xs text-muted-foreground">
                      {item.attempts}
                    </div>
                  )}
                </div>
              </Row>
            </div>
          );
        })}
      </div>
    </div>
  );
}
