import { cn } from "@pattern-stack/frontend-patterns";

export interface DurationProps {
  ms: number;
  precision?: "auto" | "s" | "ms";
  className?: string;
}

interface Formatted {
  visible: string;
  spoken: string;
}

function formatAuto(ms: number): Formatted {
  if (ms < 1000) {
    return { visible: `${ms}ms`, spoken: `${ms} milliseconds` };
  }
  if (ms < 60_000) {
    const secs = ms / 1000;
    return {
      visible: `${secs.toFixed(1)}s`,
      spoken: `${secs.toFixed(1)} seconds`,
    };
  }
  if (ms < 3_600_000) {
    const m = Math.floor(ms / 60_000);
    const s = Math.round((ms % 60_000) / 1000);
    return { visible: `${m}m ${s}s`, spoken: `${m} minutes ${s} seconds` };
  }
  if (ms < 86_400_000) {
    const h = Math.floor(ms / 3_600_000);
    const m = Math.round((ms % 3_600_000) / 60_000);
    return { visible: `${h}h ${m}m`, spoken: `${h} hours ${m} minutes` };
  }
  const d = Math.floor(ms / 86_400_000);
  const h = Math.round((ms % 86_400_000) / 3_600_000);
  return { visible: `${d}d ${h}h`, spoken: `${d} days ${h} hours` };
}

function formatS(ms: number): Formatted {
  const secs = ms / 1000;
  return {
    visible: `${secs.toFixed(1)}s`,
    spoken: `${secs.toFixed(1)} seconds`,
  };
}

function formatMs(ms: number): Formatted {
  return { visible: `${ms}ms`, spoken: `${ms} milliseconds` };
}

export function Duration({
  ms,
  precision = "auto",
  className,
}: DurationProps) {
  const { visible, spoken } =
    precision === "s"
      ? formatS(ms)
      : precision === "ms"
        ? formatMs(ms)
        : formatAuto(ms);

  return (
    <span
      aria-label={spoken}
      className={cn("font-mono text-xs text-muted-foreground", className)}
    >
      {visible}
    </span>
  );
}
