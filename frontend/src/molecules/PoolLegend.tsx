import { cn } from "@pattern-stack/frontend-patterns";
import { POOL_IDS, PoolChip, type PoolId } from "../atoms";

export interface PoolLegendProps {
  selected: PoolId | null;
  onSelect: (pool: PoolId | null) => void;
  className?: string;
}

export function PoolLegend({ selected, onSelect, className }: PoolLegendProps) {
  return (
    <div
      role="group"
      aria-label="Filter by pool"
      className={cn("flex flex-wrap items-center gap-2", className)}
    >
      <button
        type="button"
        onClick={() => onSelect(null)}
        aria-pressed={selected === null}
        className={cn(
          "text-xs px-2 py-0.5 rounded-full border transition-colors",
          "focus:outline-none focus:ring-2 focus:ring-ring",
          selected === null
            ? "bg-primary text-primary-foreground border-primary"
            : "bg-transparent text-muted-foreground border-border hover:bg-muted",
        )}
      >
        All pools
      </button>
      {POOL_IDS.map((pool) => {
        const active = selected === pool;
        return (
          <button
            key={pool}
            type="button"
            onClick={() => onSelect(active ? null : pool)}
            aria-pressed={active}
            className={cn(
              "rounded-full transition-all focus:outline-none focus:ring-2 focus:ring-ring",
              active
                ? "ring-2 ring-foreground ring-offset-1 ring-offset-background"
                : "opacity-85 hover:opacity-100",
            )}
          >
            <PoolChip pool={pool} />
          </button>
        );
      })}
    </div>
  );
}
