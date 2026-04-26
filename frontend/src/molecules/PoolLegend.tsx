import { cn } from "@pattern-stack/frontend-patterns";
import { Chip, POOL_IDS, PoolChip, type PoolId } from "../atoms";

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
      <Chip
        bgColor={
          selected === null
            ? "hsl(var(--accent))"
            : "hsl(var(--muted))"
        }
        inkColor={
          selected === null
            ? "hsl(var(--accent-foreground))"
            : "hsl(var(--muted-foreground))"
        }
        size="sm"
        active={selected === null}
        onClick={() => onSelect(null)}
        aria-label="All pools"
      >
        All pools
      </Chip>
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
