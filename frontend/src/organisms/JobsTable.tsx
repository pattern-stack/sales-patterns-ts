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
  Duration,
  IdTag,
  PoolChip,
  Timestamp,
  type PoolId,
} from "../atoms";
import type {
  JobRunStatus,
  JobRunView,
} from "../features/jobs-events/types-jobs";

const POOL_IDS_SET: ReadonlySet<string> = new Set([
  "events_inbound",
  "events_change",
  "events_outbound",
  "interactive",
  "batch",
  "onboarding",
  "billing",
]);

function isPoolId(v: string): v is PoolId {
  return POOL_IDS_SET.has(v);
}

const STATUS_VARIANT: Record<
  JobRunStatus,
  "default" | "secondary" | "destructive" | "outline"
> = {
  pending: "outline",
  running: "default",
  waiting: "secondary",
  completed: "default",
  failed: "destructive",
  timed_out: "destructive",
  canceled: "outline",
};

export interface JobsTableProps {
  items: JobRunView[];
  focusId?: string;
  loading?: boolean;
  error?: Error | null;
  onSelectCorrelation?: (rootRunId: string) => void;
  onRetry?: () => void;
}

export function JobsTable({
  items,
  focusId,
  loading,
  error,
  onSelectCorrelation,
  onRetry,
}: JobsTableProps) {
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
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>When</TableHead>
          <TableHead>Status</TableHead>
          <TableHead>Pool</TableHead>
          <TableHead>Handler</TableHead>
          <TableHead>Scope</TableHead>
          <TableHead>Correlation</TableHead>
          <TableHead>Duration</TableHead>
          <TableHead>Attempts</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {items.map((item) => {
          const focused = item.id === focusId;
          return (
            <TableRow
              key={item.id}
              ref={focused ? focusedRef : null}
              data-testid="jobs-row"
              data-run-id={item.id}
              className={cn(
                focused &&
                  "bg-primary/5 border-l-4 border-l-primary animate-[pulse_1.5s_ease-in-out_1]",
              )}
            >
              <TableCell>
                <Timestamp value={item.createdAt} format="both" />
              </TableCell>
              <TableCell>
                <Badge variant={STATUS_VARIANT[item.status]}>
                  {item.status}
                </Badge>
              </TableCell>
              <TableCell>
                {isPoolId(item.pool) ? (
                  <PoolChip pool={item.pool} />
                ) : (
                  <span className="text-xs text-muted-foreground">
                    {item.pool}
                  </span>
                )}
              </TableCell>
              <TableCell className="font-mono text-xs">{item.jobType}</TableCell>
              <TableCell>
                {item.scopeEntityType && item.scopeEntityId ? (
                  <IdTag
                    id={`${item.scopeEntityType}_${item.scopeEntityId}`}
                    copyable={false}
                  />
                ) : (
                  <span className="text-xs text-muted-foreground">—</span>
                )}
              </TableCell>
              <TableCell>
                <CorrelationId
                  rootRunId={item.rootRunId}
                  onOpen={onSelectCorrelation}
                />
              </TableCell>
              <TableCell>
                {item.durationMs !== null ? (
                  <Duration ms={item.durationMs} />
                ) : item.status === "running" ? (
                  <span className="text-xs text-muted-foreground">···</span>
                ) : (
                  <span className="text-xs text-muted-foreground">—</span>
                )}
              </TableCell>
              <TableCell className="font-mono text-xs text-muted-foreground">
                {item.attempts}
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}
