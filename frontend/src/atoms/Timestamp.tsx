import { cn } from "@pattern-stack/frontend-patterns";
import { useEffect, useState } from "react";
import { T } from "./tokens";

export interface TimestampProps {
  value: string | Date | number;
  format?: "relative" | "absolute" | "both";
  tz?: string;
  className?: string;
}

function toDate(v: string | Date | number): Date {
  return v instanceof Date ? v : new Date(v);
}

function formatRelative(date: Date, now: Date): string {
  const diffMs = now.getTime() - date.getTime();
  const abs = Math.abs(diffMs);
  const suffix = diffMs >= 0 ? "ago" : "from now";

  if (abs < 5_000) return "just now";
  if (abs < 60_000) {
    const s = Math.floor(abs / 1_000);
    return `${s}s ${suffix}`;
  }
  if (abs < 3_600_000) {
    const m = Math.floor(abs / 60_000);
    return `${m}m ${suffix}`;
  }
  if (abs < 86_400_000) {
    const h = Math.floor(abs / 3_600_000);
    return `${h}h ${suffix}`;
  }
  if (abs < 604_800_000) {
    const d = Math.floor(abs / 86_400_000);
    return d === 1 ? "yesterday" : `${d}d ${suffix}`;
  }
  return date.toLocaleDateString(undefined);
}

function formatAbsolute(date: Date, tz: string | undefined): string {
  return date.toLocaleString(undefined, {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: tz,
  });
}

export function Timestamp({
  value,
  format = "relative",
  tz,
  className,
}: TimestampProps) {
  const date = toDate(value);
  const iso = date.toISOString();
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    if (format === "absolute") return;
    const id = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(id);
  }, [format]);

  const absolute = formatAbsolute(date, tz);
  const relative = formatRelative(date, now);

  // format="relative" → relative display + absolute on hover (DESIGN-3 default).
  // format="both"     → absolute display + relative on hover (legacy callers).
  // format="absolute" → absolute display, no hover.
  const display = format === "relative" ? relative : absolute;
  const title =
    format === "relative" ? absolute : format === "both" ? relative : undefined;

  return (
    <time
      dateTime={iso}
      title={title}
      className={cn("text-muted-foreground", className)}
      style={{ fontFamily: T.font.mono, fontSize: T.fz.micro }}
    >
      {display}
    </time>
  );
}
