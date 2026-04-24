import { useEffect, useRef } from "react";
import {
  Badge,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  cn,
} from "@pattern-stack/frontend-patterns";
import {
  CorrelationId,
  IdTag,
  PoolChip,
  Timestamp,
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
}

const STATUS_VARIANT: Record<string, "default" | "secondary" | "destructive" | "outline"> = {
  pending: "outline",
  processed: "default",
  failed: "destructive",
};

function isPoolId(v: string | null): v is PoolId {
  return (
    v === "events_inbound" ||
    v === "events_change" ||
    v === "events_outbound" ||
    v === "interactive" ||
    v === "batch" ||
    v === "onboarding" ||
    v === "billing"
  );
}

export function EventsTable({
  items,
  focusId,
  loading,
  error,
  onSelectCorrelation,
  onRetry,
}: EventsTableProps) {
  const focusedRef = useRef<HTMLTableRowElement | null>(null);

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
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>When</TableHead>
          <TableHead>Pool</TableHead>
          <TableHead>Type</TableHead>
          <TableHead>Scope</TableHead>
          <TableHead>Correlation</TableHead>
          <TableHead>Status</TableHead>
          <TableHead>Source</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {items.map((item) => {
          const focused = item.id === focusId;
          return (
            <TableRow
              key={item.id}
              ref={focused ? focusedRef : null}
              data-testid="events-row"
              data-event-id={item.id}
              className={cn(
                focused &&
                  "bg-primary/5 border-l-4 border-l-primary animate-[pulse_1.5s_ease-in-out_1]",
              )}
            >
              <TableCell>
                <Timestamp value={item.occurredAt} format="both" />
              </TableCell>
              <TableCell>
                {isPoolId(item.pool) ? (
                  <PoolChip pool={item.pool} />
                ) : (
                  <span className="text-xs text-muted-foreground">—</span>
                )}
              </TableCell>
              <TableCell className="font-mono text-xs">{item.type}</TableCell>
              <TableCell>
                <IdTag
                  id={`${item.aggregateType}_${item.aggregateId}`}
                  copyable={false}
                />
              </TableCell>
              <TableCell>
                {item.rootRunId ? (
                  <CorrelationId
                    rootRunId={item.rootRunId}
                    onOpen={onSelectCorrelation}
                  />
                ) : (
                  <span className="text-xs text-muted-foreground">—</span>
                )}
              </TableCell>
              <TableCell>
                <Badge variant={STATUS_VARIANT[item.status] ?? "outline"}>
                  {item.status}
                </Badge>
              </TableCell>
              <TableCell className="text-xs text-muted-foreground">
                {item.source === "inbound"
                  ? "↓ inbound"
                  : item.source === "emitted"
                    ? "↑ emitted"
                    : "—"}
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}
