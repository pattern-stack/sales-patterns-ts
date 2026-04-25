import { cn } from "@pattern-stack/frontend-patterns";
import { T } from "./tokens";
import type { StatusVariant } from "./tokens";

// Keep legacy alias so existing callers that import StatusDotVariant still compile.
export type StatusDotVariant = StatusVariant;

export interface StatusDotProps {
  status: StatusVariant;
  size?: "sm" | "md"; // sm=6px, md=8px
  pulse?: boolean;     // auto-true when status==="running"
  label?: string;
  className?: string;
}

export function StatusDot({
  status,
  size = "sm",
  pulse,
  label,
  className,
}: StatusDotProps) {
  const isPulsing = pulse ?? status === "running";
  const resolvedLabel = label ?? `Status: ${status}`;
  const dotVar = T.statusVar[status].dot;
  const diameter = size === "sm" ? "6px" : "8px";

  return (
    <span
      role="status"
      aria-label={resolvedLabel}
      aria-live={isPulsing ? "polite" : undefined}
      className={cn("inline-flex items-center", className)}
    >
      <span
        style={{
          display: "inline-block",
          width: diameter,
          height: diameter,
          borderRadius: "50%",
          background: `hsl(var(${dotVar}))`,
          animation: isPulsing
            ? "pulseDot 1.6s ease-in-out infinite"
            : "none",
          flexShrink: 0,
        }}
      />
    </span>
  );
}
