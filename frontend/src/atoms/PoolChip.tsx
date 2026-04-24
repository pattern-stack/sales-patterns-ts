import { cn } from "@pattern-stack/frontend-patterns";
import { POOL_TOKENS, type PoolId } from "./pool-tokens";

export type { PoolId } from "./pool-tokens";

export interface PoolChipProps {
  pool: PoolId;
  showIcon?: boolean;
  showLabel?: boolean;
  size?: "sm" | "md";
  className?: string;
}

export function PoolChip({
  pool,
  showIcon = true,
  showLabel = true,
  size = "sm",
  className,
}: PoolChipProps) {
  const token = POOL_TOKENS[pool];
  const sizeClass =
    size === "sm" ? "text-xs px-2 py-0.5" : "text-sm px-3 py-1";

  return (
    <span
      role="img"
      aria-label={`Pool: ${token.label}`}
      className={cn(
        "inline-flex items-center gap-1 rounded-full font-medium",
        token.categoryClass,
        sizeClass,
        className,
      )}
    >
      {showIcon && (
        <span aria-hidden className="font-mono">
          {token.icon}
        </span>
      )}
      {showLabel && <span>{token.label}</span>}
    </span>
  );
}
