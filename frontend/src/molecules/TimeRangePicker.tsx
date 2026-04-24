import { cn } from "@pattern-stack/frontend-patterns";

export type TimeRangePreset = "last_1h" | "last_24h" | "custom";

export interface TimeRange {
  preset: TimeRangePreset;
  sinceISO: string;
}

/**
 * Computes the `since` timestamp for a preset relative to now, truncated to
 * the minute so React Query keys stay stable across re-renders. A 1-minute
 * drift is fine — we refetch every 3s independently.
 */
export function resolveRange(
  preset: TimeRangePreset,
  customSinceISO?: string,
): TimeRange {
  const nowMinute = Math.floor(Date.now() / 60_000) * 60_000;
  if (preset === "last_1h") {
    return {
      preset,
      sinceISO: new Date(nowMinute - 60 * 60_000).toISOString(),
    };
  }
  if (preset === "last_24h") {
    return {
      preset,
      sinceISO: new Date(nowMinute - 24 * 60 * 60_000).toISOString(),
    };
  }
  return {
    preset: "custom",
    sinceISO:
      customSinceISO ?? new Date(nowMinute - 60 * 60_000).toISOString(),
  };
}

export interface TimeRangePickerProps {
  value: TimeRangePreset;
  onChange: (next: TimeRangePreset) => void;
  className?: string;
}

const OPTIONS: Array<{ value: TimeRangePreset; label: string }> = [
  { value: "last_1h", label: "Last hour" },
  { value: "last_24h", label: "Last 24h" },
];

export function TimeRangePicker({
  value,
  onChange,
  className,
}: TimeRangePickerProps) {
  return (
    <div
      role="group"
      aria-label="Time range"
      className={cn("inline-flex rounded-md border border-border", className)}
    >
      {OPTIONS.map((opt) => {
        const active = value === opt.value;
        return (
          <button
            key={opt.value}
            type="button"
            onClick={() => onChange(opt.value)}
            aria-pressed={active}
            className={cn(
              "px-3 py-1 text-xs font-medium transition-colors",
              "first:rounded-l-md last:rounded-r-md",
              "focus:outline-none focus:ring-2 focus:ring-ring",
              active
                ? "bg-primary text-primary-foreground"
                : "bg-transparent text-muted-foreground hover:bg-muted",
            )}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}
