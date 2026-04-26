import { T } from "./tokens";

export interface CausationHintProps {
  /** UUID (or any string id) of the upstream event that emitted this one.
   * Last 4 chars are uppercased and shown as `?XXXX`. */
  upstreamEventId: string;
  className?: string;
}

function shortId(id: string): string {
  return id.slice(-4).toUpperCase();
}

/** Inline `← from ?<short-id>` hint, used on the scope cell when an event
 * was emitted by another job in the same correlation. */
export function CausationHint({ upstreamEventId, className }: CausationHintProps) {
  return (
    <span
      data-testid="causation-hint"
      className={className}
      style={{
        fontFamily: T.font.mono,
        fontSize: T.fz.tiny,
        color: "hsl(var(--muted-foreground))",
        whiteSpace: "nowrap",
      }}
    >
      ← from ?{shortId(upstreamEventId)}
    </span>
  );
}
