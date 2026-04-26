import { Lock } from "lucide-react";
import { Chip } from "./Chip";
import { POOL_TOKENS } from "./pool-tokens";
import type { PoolId } from "./pool-tokens";

export type { PoolId } from "./pool-tokens";

export interface PoolChipProps {
  pool: PoolId;
  size?: "sm" | "md" | "lg";
  iconSize?: number;
  showIcon?: boolean;
  showLabel?: boolean;
  active?: boolean;
  onClick?: () => void;
  className?: string;
}

export function PoolChip({
  pool,
  size = "sm",
  iconSize,
  showIcon = true,
  showLabel = true,
  active = false,
  onClick,
  className,
}: PoolChipProps) {
  const token = POOL_TOKENS[pool];
  const Icon = token.icon;

  const resolvedIconSize = iconSize ?? (size === "lg" ? 14 : 12);

  const bgColor = `hsl(var(${token.bgVar}))`;
  const inkColor = `hsl(var(${token.inkVar}))`;

  return (
    <Chip
      bgColor={bgColor}
      inkColor={inkColor}
      size={size}
      active={active}
      onClick={onClick}
      className={className}
      aria-label={`Pool: ${token.label}`}
      role="img"
    >
      {/* Reserved pools: Lock replaces the pool icon (one glyph, not two) */}
      {showIcon && token.reserved && (
        <Lock size={resolvedIconSize - 2} aria-hidden style={{ flexShrink: 0 }} />
      )}
      {showIcon && !token.reserved && (
        <Icon size={resolvedIconSize} aria-hidden style={{ flexShrink: 0 }} />
      )}
      {showLabel && <span>{token.label}</span>}
    </Chip>
  );
}
