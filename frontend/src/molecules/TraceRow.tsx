import { Duration, ID, PoolChip, Row, StatusBadge, Timestamp, POOL_IDS, type PoolId, type StatusVariant } from "../atoms";
import type { TimelineItem } from "../features/jobs-events/types-jobs";

const POOL_IDS_SET = new Set<string>(POOL_IDS);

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
    <div
      data-testid="trace-row"
      data-kind={item.kind}
      data-item-id={id}
      className={indent === 1 ? "ml-6" : undefined}
    >
      <Row onClick={onOpen} className={className}>
        <span className="font-mono text-sm text-muted-foreground pt-0.5">
          {icon}
        </span>
        <div className="flex-1 min-w-0" style={{ marginLeft: "var(--row-pad-x)" }}>
          <div className="flex flex-wrap items-center gap-2">
            <ID value={title} copyable={false} />
            {isPoolId(pool) && <PoolChip pool={pool} size="sm" />}
            {durationMs !== null && <Duration ms={durationMs} />}
          </div>
          <div className="text-xs text-muted-foreground mt-0.5 truncate">
            {item.kind === "event"
              ? <ID value={subtitle} copyable={false} />
              : <StatusBadge status={subtitle as StatusVariant} />}
          </div>
          {error && (
            <div className="text-xs text-destructive mt-0.5 truncate">{error}</div>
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
