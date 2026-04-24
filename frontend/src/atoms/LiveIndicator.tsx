import { cn } from "@pattern-stack/frontend-patterns";

export interface LiveIndicatorProps {
  active: boolean;
  label?: string;
  className?: string;
}

export function LiveIndicator({
  active,
  label = "Live",
  className,
}: LiveIndicatorProps) {
  const ariaLabel = active
    ? `${label} — connected`
    : `${label} — paused`;

  return (
    <span
      role="status"
      aria-live="polite"
      aria-label={ariaLabel}
      className={cn(
        "inline-flex items-center gap-2 text-xs font-mono",
        active ? "text-primary" : "text-muted-foreground",
        className,
      )}
    >
      <span
        className={cn(
          "inline-block w-2 h-2 rounded-full",
          active ? "bg-primary animate-pulse" : "bg-muted-foreground/40",
        )}
      />
      {label}
    </span>
  );
}
