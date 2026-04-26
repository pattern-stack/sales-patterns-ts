import { cn } from "@pattern-stack/frontend-patterns";
import {
  Duration,
  ID,
  POOL_IDS,
  PoolChip,
  Row,
  StatusBadge,
  Timestamp,
  type PoolId,
  type StatusVariant,
} from "../atoms";
import type { TimelineItem } from "../features/jobs-events/types-jobs";

const POOL_IDS_SET = new Set<string>(POOL_IDS);

function isPoolId(v: string | null): v is PoolId {
  return v !== null && POOL_IDS_SET.has(v);
}

/**
 * Public API for DESIGN-1 (#66) consumption.
 *
 * Locked contract — DESIGN-1 will compose TraceRow inside the trace
 * section of the correlation drawer with explicit `indent` levels per
 * tree depth and `focused` set on the row matching the drawer's anchor
 * event.
 */
export interface TraceRowProps {
  /** Timeline item — discriminated union of event | job. */
  item: TimelineItem;
  /** Click handler, typically navigates to the focused row. */
  onOpen?: () => void;
  /**
   * Tree depth. Each level = 24px left padding + a 1px connector line
   * on the left edge. 0 = root, max = 3 (deeper trees should clamp to 3).
   */
  indent?: 0 | 1 | 2 | 3;
  /**
   * When true, append "— this event" in muted text after the title.
   * Marks the row corresponding to the event the drawer is anchored on.
   */
  focused?: boolean;
  /** Optional extra classes merged into the row wrapper. */
  className?: string;
}

const INDENT_PX: Record<0 | 1 | 2 | 3, number> = {
  0: 0,
  1: 24,
  2: 48,
  3: 72,
};

export function TraceRow({
  item,
  onOpen,
  indent = 0,
  focused = false,
  className,
}: TraceRowProps) {
  const pool = item.kind === "event" ? item.event.pool : item.job.pool;
  const title = item.kind === "event" ? item.event.type : item.job.jobType;
  const id = item.kind === "event" ? item.event.id : item.job.id;
  const subtitle =
    item.kind === "event"
      ? `${item.event.aggregateType}/${item.event.aggregateId} · ${item.event.id}`
      : item.job.id;
  const error =
    item.kind === "job" && item.job.error
      ? formatError(item.job.error)
      : null;
  const durationMs = item.kind === "job" ? item.job.durationMs : null;
  const jobStatus = item.kind === "job" ? (item.job.status as StatusVariant) : null;
  // Event glyph: open diamond (◇). Job glyph: filled square (▧).
  const icon = item.kind === "event" ? "◇" : "▧";
  const hasConnector = indent > 0;

  return (
    <div
      data-testid="trace-row"
      data-kind={item.kind}
      data-item-id={id}
      data-indent={indent}
      data-focused={focused ? "true" : undefined}
      className={cn(className)}
      style={{
        marginLeft: `${INDENT_PX[indent]}px`,
        borderLeft: hasConnector ? "1px solid hsl(var(--border))" : undefined,
        paddingLeft: hasConnector ? "8px" : undefined,
      }}
    >
      <Row onClick={onOpen} height="var(--row-height-compact, 32px)">
        <span
          className="font-mono text-sm text-muted-foreground pt-0.5"
          aria-hidden="true"
        >
          {icon}
        </span>
        <div
          className="flex-1 min-w-0"
          style={{ marginLeft: "var(--row-pad-x)" }}
        >
          <div className="flex flex-wrap items-center gap-2">
            <ID value={title} copyable={false} />
            {jobStatus && (
              <StatusBadge
                status={jobStatus}
                size="sm"
                withDot
                className="trace-row-status"
              />
            )}
            {isPoolId(pool) && <PoolChip pool={pool} size="sm" />}
            {durationMs !== null && <Duration ms={durationMs} />}
            {focused && (
              <span
                data-testid="trace-row-focus-marker"
                className="text-xs text-muted-foreground italic"
              >
                — this event
              </span>
            )}
          </div>
          <div className="text-xs text-muted-foreground mt-0.5 truncate font-mono">
            {subtitle}
          </div>
          {error && (
            <div className="text-xs text-destructive mt-0.5 truncate">
              {error}
            </div>
          )}
        </div>
        <Timestamp value={item.at} format="both" />
      </Row>
    </div>
  );
}

function formatError(err: unknown): string {
  if (typeof err === "string") return err;
  if (err && typeof err === "object" && "message" in err) {
    const m = (err as { message?: unknown }).message;
    if (typeof m === "string") return m;
  }
  return "error";
}
