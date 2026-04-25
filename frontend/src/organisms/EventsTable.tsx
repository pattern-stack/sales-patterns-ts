import { useEffect, useRef } from "react";
import { Inbox, Send } from "lucide-react";
import {
  Skeleton,
} from "@pattern-stack/frontend-patterns";
import {
  EmptyCell,
  ID,
  PoolChip,
  Row,
  StatusBadge,
  Timestamp,
  T,
  POOL_IDS,
  type PoolId,
  type StatusVariant,
} from "../atoms";
import type { EventView } from "../features/jobs-events/types";

export interface EventsTableProps {
  items: EventView[];
  focusId?: string;
  loading?: boolean;
  error?: Error | null;
  onSelectCorrelation?: (rootRunId: string) => void;
  onRetry?: () => void;
  /** Narrow mode — used when the correlation drawer is open to prevent column truncation */
  narrow?: boolean;
}

const POOL_IDS_SET = new Set<string>(POOL_IDS);

function isPoolId(v: string | null): v is PoolId {
  return v !== null && POOL_IDS_SET.has(v);
}

/** Map event status strings to a valid StatusVariant. */
function toStatusVariant(status: string): StatusVariant {
  if (status === "processed") return "completed";
  const known: StatusVariant[] = [
    "pending",
    "running",
    "waiting",
    "completed",
    "failed",
    "timed_out",
    "canceled",
  ];
  if ((known as string[]).includes(status)) return status as StatusVariant;
  return "pending";
}

/** Renders the Source cell with a directional Lucide icon. */
function SourceCell({ source }: { source: string }) {
  const iconStyle: React.CSSProperties = {
    display: "inline-flex",
    alignItems: "center",
    gap: "var(--space-1)",
    fontFamily: T.font.mono,
    fontSize: T.fz.tiny,
    color: "hsl(var(--muted-foreground))",
  };
  if (source === "inbound") {
    return (
      <span style={iconStyle}>
        <Inbox size={12} aria-hidden /> inbound
      </span>
    );
  }
  if (source === "emitted") {
    return (
      <span style={iconStyle}>
        <Send size={12} aria-hidden /> emitted
      </span>
    );
  }
  return <ID value={source} copyable={false} />;
}

/** Full grid: When | Pool | Type | Scope | Correlation | Status | Source */
const GRID_FULL = "120px 110px 1fr 130px 140px 90px 80px";
/** Narrow grid (drawer open): drop Source, shrink Scope, keep Type/Correlation readable */
const GRID_NARROW = "110px 90px 1fr 100px 130px 80px";

export function EventsTable({
  items,
  focusId,
  loading,
  error,
  onSelectCorrelation,
  onRetry,
  narrow = false,
}: EventsTableProps) {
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
        <span className="text-destructive font-medium">
          Failed to load events.
        </span>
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
      <div className="space-y-2" data-testid="events-table-loading">
        {Array.from({ length: 10 }).map((_, i) => (
          <Skeleton key={i} className="h-8 w-full" />
        ))}
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div
        data-testid="events-table-empty"
        className="flex items-center justify-center min-h-[240px] text-center text-muted-foreground text-sm"
      >
        No events in the selected range — expand the time window or clear filters.
      </div>
    );
  }

  return (
    <div role="table" aria-label="Events">
      {/* Column headers */}
      <div
        role="row"
        style={{
          display: "grid",
          gridTemplateColumns: grid,
          padding: "4px var(--row-pad-x)",
          borderBottom: "1px solid hsl(var(--border))",
        }}
        className="text-xs text-muted-foreground font-medium select-none"
      >
        <span>When</span>
        <span>Pool</span>
        <span>Type</span>
        <span>Scope</span>
        <span>Correlation</span>
        <span>Status</span>
        {!narrow && <span>Source</span>}
      </div>

      {/* Data rows */}
      <div role="rowgroup">
        {items.map((item) => {
          const focused = item.id === focusId;
          return (
            <div
              key={item.id}
              ref={focused ? focusedRef : null}
              data-testid="events-row"
              data-event-id={item.id}
            >
              <Row
                onClick={() => onSelectCorrelation?.(item.rootRunId ?? "")}
                selected={focused}
              >
                {/* Grid wrapper for cells */}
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
                    <Timestamp value={item.occurredAt} format="both" />
                  </div>

                  {/* Pool */}
                  <div>
                    {isPoolId(item.pool)
                      ? <PoolChip pool={item.pool} size="sm" />
                      : <EmptyCell />}
                  </div>

                  {/* Type — 1fr, use min-w-0 to prevent blowout */}
                  <div className="min-w-0">
                    <ID value={item.type} copyable={true} />
                  </div>

                  {/* Scope */}
                  <div className="min-w-0">
                    <ID value={`${item.aggregateType}_${item.aggregateId}`} copyable={false} />
                  </div>

                  {/* Correlation */}
                  <div>
                    {item.rootRunId
                      ? <ID value={item.rootRunId} truncate={8} copyable={true} />
                      : <EmptyCell />}
                  </div>

                  {/* Status */}
                  <div>
                    <StatusBadge status={toStatusVariant(item.status)} />
                  </div>

                  {/* Source — hidden in narrow mode (drawer open) */}
                  {!narrow && (
                    <div>
                      {item.source
                        ? <SourceCell source={item.source} />
                        : <EmptyCell />}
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
