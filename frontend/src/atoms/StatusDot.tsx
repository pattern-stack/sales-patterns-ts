import { cn } from "@pattern-stack/frontend-patterns";

export type StatusDotVariant =
  | "pending"
  | "running"
  | "waiting"
  | "completed"
  | "failed"
  | "timed_out"
  | "canceled";

export interface StatusDotProps {
  status: StatusDotVariant;
  label?: string;
  pulse?: boolean;
  size?: "sm" | "md";
  className?: string;
}

const VARIANT_CLASS: Record<StatusDotVariant, string> = {
  pending: "bg-muted",
  running: "bg-primary",
  waiting: "bg-warning",
  completed: "bg-primary",
  failed: "bg-destructive",
  timed_out: "bg-destructive",
  canceled: "bg-muted",
};

export function StatusDot({
  status,
  label,
  pulse,
  size = "sm",
  className,
}: StatusDotProps) {
  const isPulsing = pulse ?? status === "running";
  const sizeClass = size === "sm" ? "w-2 h-2" : "w-3 h-3";
  const resolvedLabel = label ?? `Status: ${status}`;

  return (
    <span
      role="status"
      aria-label={resolvedLabel}
      aria-live={isPulsing ? "polite" : undefined}
      className={cn("inline-flex items-center", className)}
    >
      <span
        className={cn(
          "inline-block rounded-full",
          sizeClass,
          VARIANT_CLASS[status],
          isPulsing && "animate-pulse",
        )}
      />
    </span>
  );
}
