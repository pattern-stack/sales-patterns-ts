import { ID } from "./ID";
import { EmptyCell } from "./EmptyCell";

export type TriggerSource =
  | "event"
  | "parent"
  | "cron"
  | "schedule"
  | "manual"
  | null;

export interface TriggerRefProps {
  source: TriggerSource;
  ref: string | null;
  /** Short-id length (default 6). */
  truncate?: number;
  className?: string;
}

/**
 * Renders job-run trigger provenance as a labeled short-id pair:
 *   - source="event"  + ref → `event <short-evt-id>`
 *   - source="parent" + ref → `parent <short-run-id>`
 *   - source ∈ {cron, schedule, manual} or ref missing → <EmptyCell />
 *   - source=null → <EmptyCell />
 *
 * The mono-id segment composes the existing `ID` atom (non-copyable, muted).
 */
export function TriggerRef({
  source,
  ref,
  truncate = 6,
  className,
}: TriggerRefProps) {
  const labeled = source === "event" || source === "parent";
  if (!labeled || !ref) {
    return <EmptyCell />;
  }
  return (
    <span
      data-testid="trigger-ref"
      className={
        "font-mono text-xs text-muted-foreground inline-flex items-center gap-1 min-w-0 " +
        (className ?? "")
      }
    >
      <span className="uppercase tracking-wider">{source}</span>
      <ID value={ref} truncate={truncate} copyable={false} muted />
    </span>
  );
}
