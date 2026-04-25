import { cn } from "@pattern-stack/frontend-patterns";
import { T } from "./tokens";

export interface EmptyCellProps {
  className?: string;
}

export function EmptyCell({ className }: EmptyCellProps) {
  return (
    <span
      aria-hidden
      className={cn(className)}
      style={{
        fontFamily: T.font.mono,
        fontSize: T.fz.tiny,
        color: "hsl(var(--muted-foreground))",
        userSelect: "none",
      }}
    >
      —
    </span>
  );
}
