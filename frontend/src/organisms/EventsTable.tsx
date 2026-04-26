import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { Skeleton } from "@pattern-stack/frontend-patterns";
import {
  CausationHint,
  Direction,
  EmptyCell,
  ID,
  PoolChip,
  Row,
  Timestamp,
  T,
  POOL_IDS,
  type PoolId,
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

/**
 * EventView fields not yet on the wire (rendered defensively):
 *   - causedBy: { id: string } — upstream event in the same correlation
 *     that emitted this one. Used for the inline `← from ?<short-id>` hint.
 *   - downstreamJobsCount: number — bridge-dispatched job count.
 *     Used for `↑ emitted N jobs` / `↓ inbound N jobs`.
 *
 * Follow-up: surface both on EventViewSchema + the backend EventView DTO.
 */
type EventViewMaybeWired = EventView & {
  causedBy?: { id: string } | null;
  downstreamJobsCount?: number | null;
};

/** `?rollup=on` query flag — keeps the speculative chevron opt-in. */
function isRollupEnabled(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return new URLSearchParams(window.location.search).get("rollup") === "on";
  } catch {
    return false;
  }
}

interface RenderRowArgs {
  item: EventViewMaybeWired;
  focused: boolean;
  grid: string;
  onClick: () => void;
  chevron: { open: boolean; count: number; onToggle: () => void } | null;
  rollupOn: boolean;
  indent?: boolean;
}

function renderRow(args: RenderRowArgs) {
  const { item, focused, grid, onClick, chevron, rollupOn, indent } = args;
  const causedBy = item.causedBy;
  return (
    <Row onClick={onClick} selected={focused} key={item.id}>
      <div
        style={{
          display: "grid",
          gridTemplateColumns: grid,
          alignItems: "center",
          width: "100%",
          gap: "var(--row-pad-x)",
          paddingLeft: indent ? "32px" : 0,
        }}
      >
        {/* When + (optional) chevron toggle */}
        <div style={{ display: "flex", alignItems: "center", gap: "var(--space-1)" }}>
          {rollupOn ? (
            chevron ? (
              <button
                type="button"
                aria-label={chevron.open ? "Collapse" : "Expand"}
                aria-expanded={chevron.open}
                onClick={(e) => {
                  e.stopPropagation();
                  chevron.onToggle();
                }}
                style={{
                  background: "transparent",
                  border: "none",
                  padding: 0,
                  cursor: "pointer",
                  display: "inline-flex",
                  alignItems: "center",
                  color: "hsl(var(--muted-foreground))",
                }}
                data-testid="events-rollup-chevron"
              >
                {chevron.open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
              </button>
            ) : (
              <span style={{ width: 14, display: "inline-block" }} />
            )
          ) : null}
          <Timestamp value={item.occurredAt} format="relative" />
          {rollupOn && chevron ? (
            <span style={{ fontSize: T.fz.tiny, color: "hsl(var(--muted-foreground))" }}>
              +{chevron.count}
            </span>
          ) : null}
        </div>

        {/* Type */}
        <div className="min-w-0">
          <ID value={item.type} copyable={true} />
        </div>

        {/* Pool */}
        <div>
          {isPoolId(item.pool) ? <PoolChip pool={item.pool} size="sm" /> : <EmptyCell />}
        </div>

        {/* Scope + inline causation hint */}
        <div className="min-w-0" style={{ display: "flex", alignItems: "center", gap: "var(--space-2)" }}>
          <ID value={`${item.aggregateType}_${item.aggregateId}`} copyable={false} />
          {causedBy ? <CausationHint upstreamEventId={causedBy.id} /> : null}
        </div>

        {/* Direction (right-aligned) */}
        <div style={{ textAlign: "right" }}>
          <DirectionCell event={item} />
        </div>
      </div>
    </Row>
  );
}

/** Wraps the `Direction` atom; renders an empty-cell when direction is null. */
function DirectionCell({ event }: { event: EventViewMaybeWired }) {
  const direction = event.direction;
  if (!direction) return <EmptyCell />;
  return <Direction direction={direction} jobsCount={event.downstreamJobsCount} />;
}

/**
 * Grid columns: When | Type | Pool | Scope | Direction (right-aligned).
 * Status + Correlation columns dropped per DESIGN-3.
 */
const GRID_FULL =
  "150px minmax(180px, 240px) 110px minmax(200px, 1fr) 160px";
const GRID_NARROW =
  "140px minmax(160px, 220px) 90px minmax(160px, 1fr) 140px";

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
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const rollupOn = isRollupEnabled();

  useEffect(() => {
    if (focusId && focusedRef.current) {
      focusedRef.current.scrollIntoView({ block: "center", behavior: "smooth" });
    }
  }, [focusId]);

  /**
   * Roll-up: group `*.field_changed` rows under the matching `*.updated`
   * row sharing `(rootRunId, aggregateId)`. Behind `?rollup=on` flag —
   * when off, all rows render flat (no parent/child collapse).
   */
  const { childrenByParent, childIds } = useMemo(() => {
    if (!rollupOn) {
      return { childrenByParent: new Map<string, EventView[]>(), childIds: new Set<string>() };
    }
    const updates = new Map<string, string>();
    for (const e of items) {
      if (e.rootRunId && e.type.endsWith(".updated")) {
        updates.set(`${e.rootRunId}|${e.aggregateId}`, e.id);
      }
    }
    const childrenByParent = new Map<string, EventView[]>();
    const childIds = new Set<string>();
    for (const e of items) {
      if (e.rootRunId && e.type.endsWith(".field_changed")) {
        const parentId = updates.get(`${e.rootRunId}|${e.aggregateId}`);
        if (parentId) {
          const arr = childrenByParent.get(parentId) ?? [];
          arr.push(e);
          childrenByParent.set(parentId, arr);
          childIds.add(e.id);
        }
      }
    }
    return { childrenByParent, childIds };
  }, [items, rollupOn]);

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
      {/* Header row — sr-only per DESIGN-3 (visible columns are self-describing). */}
      <div
        role="row"
        className="sr-only"
        style={{
          display: "grid",
          gridTemplateColumns: grid,
          gap: "var(--row-pad-x)",
        }}
      >
        <span>When</span>
        <span>Type</span>
        <span>Pool</span>
        <span>Scope</span>
        <span>Direction</span>
      </div>

      {/* Data rows */}
      <div role="rowgroup">
        {items.map((rawItem) => {
          const item = rawItem as EventViewMaybeWired;
          if (childIds.has(item.id)) return null;
          const focused = item.id === focusId;
          const children = childrenByParent.get(item.id);
          const isOpen = !!children && expanded.has(item.id);
          return (
            <div
              key={item.id}
              ref={focused ? focusedRef : null}
              data-testid="events-row"
              data-event-id={item.id}
            >
              {renderRow({
                item,
                focused,
                grid,
                rollupOn,
                onClick: () => onSelectCorrelation?.(item.rootRunId ?? ""),
                chevron: children
                  ? {
                      open: isOpen,
                      count: children.length,
                      onToggle: () =>
                        setExpanded((prev) => {
                          const next = new Set(prev);
                          if (next.has(item.id)) {
                            next.delete(item.id);
                          } else {
                            next.add(item.id);
                          }
                          return next;
                        }),
                    }
                  : null,
              })}
              {isOpen && children
                ? children.map((child) =>
                    renderRow({
                      item: child as EventViewMaybeWired,
                      focused: false,
                      grid,
                      rollupOn,
                      onClick: () => onSelectCorrelation?.(child.rootRunId ?? ""),
                      chevron: null,
                      indent: true,
                    }),
                  )
                : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}
