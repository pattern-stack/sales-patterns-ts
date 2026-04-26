import { T } from "./tokens";

export type DirectionValue = "inbound" | "change" | "outbound";

export interface DirectionProps {
  direction: DirectionValue;
  /** Bridge-dispatched downstream job count. Pass `null`/`undefined` when
   * the wire shape doesn't yet expose it — renders as `?`. */
  jobsCount?: number | null;
  className?: string;
}

/**
 * `↑ emitted N jobs` (change/outbound) or `↓ inbound N jobs` (inbound).
 *
 * Right-aligned in row contexts; the atom itself is layout-agnostic and
 * leaves alignment to the parent.
 */
export function Direction({ direction, jobsCount, className }: DirectionProps) {
  const inbound = direction === "inbound";
  const arrow = inbound ? "↓" : "↑";
  const verb = inbound ? "inbound" : "emitted";
  const countLabel = jobsCount == null ? "?" : String(jobsCount);
  return (
    <span
      data-testid="direction"
      data-direction={direction}
      className={className}
      style={{
        fontFamily: T.font.mono,
        fontSize: T.fz.tiny,
        color: "hsl(var(--muted-foreground))",
        fontVariantNumeric: "tabular-nums",
        whiteSpace: "nowrap",
      }}
    >
      {arrow} {verb} {countLabel} jobs
    </span>
  );
}
