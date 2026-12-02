import { cn } from "@pattern-stack/frontend-patterns";
import { T } from "./tokens";

export interface ChipProps {
  children: React.ReactNode;
  /** Any valid CSS color, e.g. "hsl(var(--status-running-bg))" */
  bgColor: string;
  /** Any valid CSS color — text + border ink */
  inkColor: string;
  size?: "sm" | "md" | "lg";
  /**
   * Visual variant.
   * - `filled` (default): solid `bgColor` background with `inkColor` text.
   * - `ghost`: transparent background with a 1px `currentColor` border + muted ink.
   *   Used for inactive filter-row chips so the active state reads clearly.
   *   Consumers (e.g. PoolChip) keep the `filled` default — DESIGN-5/6 opt
   *   filter rows into `variant="ghost"` for the inactive state.
   */
  variant?: "filled" | "ghost";
  /** 45-deg repeating stripe overlay for reserved/degraded states */
  hatched?: boolean;
  active?: boolean;
  onClick?: () => void;
  className?: string;
  "aria-label"?: string;
  role?: string;
}

const SIZE_STYLES: Record<
  NonNullable<ChipProps["size"]>,
  { height: string; fontSize: string; paddingX: string }
> = {
  sm: { height: "19px", fontSize: T.fz.micro, paddingX: "9px" },
  md: { height: "21px", fontSize: T.fz.tiny,  paddingX: "10px" },
  lg: { height: "24px", fontSize: T.fz.small, paddingX: "11px" },
};

export function Chip({
  children,
  bgColor,
  inkColor,
  size = "md",
  variant = "filled",
  hatched = false,
  active = false,
  onClick,
  className,
  "aria-label": ariaLabel,
  role,
}: ChipProps) {
  const sz = SIZE_STYLES[size];
  const isGhost = variant === "ghost";

  const restingRing = `inset 0 0 0 1px color-mix(in srgb, ${inkColor} 22%, transparent)`;
  const ghostRing = `inset 0 0 0 1px currentColor`;
  const activeShadow = active
    ? `inset 0 0 0 1.5px ${inkColor}, var(--chalk-inset)`
    : isGhost
      ? ghostRing
      : `${restingRing}, var(--chalk-inset)`;

  const backgroundImage =
    hatched && !isGhost
      ? `repeating-linear-gradient(
        45deg,
        transparent 0 3px,
        color-mix(in srgb, ${inkColor} 25%, transparent) 3px 4px
      )`
      : undefined;

  return (
    <span
      role={role ?? (onClick ? "button" : undefined)}
      aria-label={ariaLabel}
      tabIndex={onClick ? 0 : undefined}
      onClick={onClick}
      onKeyDown={
        onClick
          ? (e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onClick();
              }
            }
          : undefined
      }
      className={cn(
        "inline-flex items-center gap-1 font-medium select-none whitespace-nowrap overflow-hidden",
        isGhost && "bg-transparent text-muted-foreground",
        className,
      )}
      style={{
        height: sz.height,
        fontSize: sz.fontSize,
        lineHeight: 1,
        paddingLeft: sz.paddingX,
        paddingRight: sz.paddingX,
        borderRadius: "var(--radius-pill)",
        backgroundColor: isGhost ? "transparent" : bgColor,
        color: isGhost ? "hsl(var(--muted-foreground))" : inkColor,
        boxShadow: activeShadow,
        backgroundImage,
        cursor: onClick ? "pointer" : "default",
        transition: `box-shadow var(--motion-fast) var(--ease-out)`,
      }}
    >
      {children}
    </span>
  );
}
