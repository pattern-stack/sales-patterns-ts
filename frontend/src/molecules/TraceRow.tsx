import { cn } from "@pattern-stack/frontend-patterns";
import { Duration, PoolChip, Timestamp, type PoolId } from "../atoms";
import type { TimelineItem } from "../features/jobs-events/types-jobs";

const POOL_IDS_SET: ReadonlySet<string> = new Set([
  "events_inbound",
  "events_change",
  "events_outbound",
  "interactive",
  "batch",
  "onboarding",
  "billing",
]);

function isPoolId(v: string | null): v is PoolId {
  return v !== null && POOL_IDS_SET.has(v);
}

export interface TraceRowProps {
  item: TimelineItem;
  onOpen?: () => void;
  indent?: 0 | 1;
  className?: string;
}

export function TraceRow({ item, onOpen, indent = 0, className }: TraceRowProps) {
  const pool = item.kind === "event" ? item.event.pool : item.job.pool;
  const title =
    item.kind === "event" ? item.event.type : item.job.jobType;
  const subtitle =
    item.kind === "event"
      ? `${item.event.aggregateType}/${item.event.aggregateId}`
      : item.job.status;
  const id = item.kind === "event" ? item.event.id : item.job.id;
  const error =
    item.kind === "job" && item.job.error
      ? formatError(item.job.error)
      : null;
  const durationMs = item.kind === "job" ? item.job.durationMs : null;
  const icon = item.kind === "event" ? "◇" : "▧";

  return (
    <button
      type="button"
      onClick={onOpen}
      data-testid="trace-row"
      data-kind={item.kind}
      data-item-id={id}
      className={cn(
        "w-full text-left flex items-start gap-3 py-2 px-3 rounded-md",
        "hover:bg-muted focus:outline-none focus:ring-2 focus:ring-ring",
        indent === 1 && "ml-6",
        className,
      )}
    >
      <span className="font-mono text-sm text-muted-foreground pt-0.5">
        {icon}
      </span>
      <div className="flex-1 min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-xs">{title}</span>
          {isPoolId(pool) && <PoolChip pool={pool} size="sm" />}
          {durationMs !== null && <Duration ms={durationMs} />}
        </div>
        <div className="text-xs text-muted-foreground mt-0.5 truncate">
          {subtitle}
        </div>
        {error && (
          <div className="text-xs text-destructive mt-0.5 truncate">
            {error}
          </div>
        )}
      </div>
      <Timestamp value={item.at} format="both" />
    </button>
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
