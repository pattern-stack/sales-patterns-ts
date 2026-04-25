import { cn } from "@pattern-stack/frontend-patterns";

export interface RowProps {
  children: React.ReactNode;
  onClick?: () => void;
  selected?: boolean;
  accentColor?: string; // default "hsl(var(--primary))"
  height?: string;      // default "var(--row-height-cozy)"
  className?: string;
}

export function Row({
  children,
  onClick,
  selected = false,
  accentColor = "hsl(var(--primary))",
  height = "var(--row-height-cozy)",
  className,
}: RowProps) {
  return (
    <div
      role={onClick ? "row" : undefined}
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
      className={cn(className)}
      style={{
        display: "flex",
        alignItems: "center",
        minHeight: height,
        padding: `var(--row-pad-y) var(--row-pad-x)`,
        borderLeft: selected
          ? `2px solid ${accentColor}`
          : "2px solid transparent",
        background: selected
          ? "hsl(var(--row-selected-bg))"
          : undefined,
        cursor: onClick ? "pointer" : "default",
        transition: `background var(--motion-fast) var(--ease-out), border-color var(--motion-fast) var(--ease-out)`,
        outline: "none",
        boxSizing: "border-box",
      }}
      // Hover handled via CSS class to avoid JS overhead
      onMouseEnter={
        !selected && onClick
          ? (e) => {
              (e.currentTarget as HTMLDivElement).style.background = "hsl(var(--hover-bg))";
            }
          : undefined
      }
      onMouseLeave={
        !selected && onClick
          ? (e) => {
              (e.currentTarget as HTMLDivElement).style.background = "";
            }
          : undefined
      }
    >
      {children}
    </div>
  );
}
