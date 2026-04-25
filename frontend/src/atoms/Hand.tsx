import { cn } from "@pattern-stack/frontend-patterns";
import { T } from "./tokens";

export interface HandProps {
  children: React.ReactNode;
  size?: number;    // px, default 16
  color?: string;   // CSS color, default "hsl(var(--primary))"
  className?: string;
}

export function Hand({
  children,
  size = 16,
  color = "hsl(var(--primary))",
  className,
}: HandProps) {
  return (
    <span
      className={cn(className)}
      style={{
        fontFamily: T.font.hand,
        fontSize: `${size}px`,
        color,
        lineHeight: 1.2,
      }}
    >
      {children}
    </span>
  );
}
