import { cn } from "@pattern-stack/frontend-patterns";
import type { ReactNode } from "react";

export interface StatCardProps {
  label: string;
  value: ReactNode;
  sublabel?: ReactNode;
  tone?: "default" | "positive" | "warning" | "destructive";
  loading?: boolean;
  className?: string;
}

const TONE_CLASS: Record<NonNullable<StatCardProps["tone"]>, string> = {
  default: "text-foreground",
  positive: "text-primary",
  warning: "text-warning",
  destructive: "text-destructive",
};

export function StatCard({
  label,
  value,
  sublabel,
  tone = "default",
  loading,
  className,
}: StatCardProps) {
  return (
    <div
      data-testid="stat-card"
      className={cn(
        "flex flex-col gap-1 p-4 rounded-lg border border-border bg-card",
        className,
      )}
    >
      <div className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
        {label}
      </div>
      <div
        className={cn(
          "text-3xl font-semibold font-serif",
          TONE_CLASS[tone],
          loading && "animate-pulse text-muted-foreground",
        )}
      >
        {loading ? "…" : value}
      </div>
      {sublabel && (
        <div className="text-xs text-muted-foreground">{sublabel}</div>
      )}
    </div>
  );
}
