import type { CSSProperties } from "react";
import { cn } from "@pattern-stack/frontend-patterns";
import { T } from "./tokens";

export interface CardProps {
  children: React.ReactNode;
  title?: React.ReactNode;
  subtitle?: React.ReactNode;
  headerRight?: React.ReactNode;
  pad?: string;      // default "var(--space-4)"
  noPad?: boolean;
  className?: string;
  bodyClassName?: string;
  /** Optional outer style override — merges over the default card surface. */
  style?: CSSProperties;
}

export function Card({
  children,
  title,
  subtitle,
  headerRight,
  pad = "var(--space-4)",
  noPad = false,
  className,
  bodyClassName,
  style,
}: CardProps) {
  const hasHeader = title != null || subtitle != null || headerRight != null;

  return (
    <div
      className={cn(className)}
      style={{
        background: "hsl(var(--card))",
        border: "1px solid hsl(var(--border))",
        borderRadius: T.radius.lg,
        boxShadow: T.shadow.s1,
        overflow: "hidden",
        ...style,
      }}
    >
      {hasHeader && (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: `var(--space-3) var(--space-4)`,
            borderBottom: "1px solid hsl(var(--border))",
            background: "hsl(var(--muted) / 0.25)",
          }}
        >
          <div>
            {title && (
              <span
                style={{
                  fontFamily: T.font.sans,
                  fontSize: T.fz.base,
                  fontWeight: 600,
                  color: "hsl(var(--foreground))",
                  display: "block",
                }}
              >
                {title}
              </span>
            )}
            {subtitle && (
              <span
                style={{
                  fontFamily: T.font.mono,
                  fontSize: T.fz.micro,
                  color: "hsl(var(--muted-foreground))",
                  display: "block",
                  marginTop: "2px",
                }}
              >
                {subtitle}
              </span>
            )}
          </div>
          {headerRight && <div>{headerRight}</div>}
        </div>
      )}
      <div
        className={cn(bodyClassName)}
        style={{ padding: noPad ? 0 : pad }}
      >
        {children}
      </div>
    </div>
  );
}
