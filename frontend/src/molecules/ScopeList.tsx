import type { LucideIcon } from "lucide-react";
import { cn } from "@pattern-stack/frontend-patterns";
import { EmptyCell, ScopeChip } from "../atoms";

export interface ScopeListProps {
  scopes: Array<{
    key: string;
    label: string;
    icon?: LucideIcon;
    granted?: boolean;
  }>;
  /**
   * Caption rendered next to the empty marker when `scopes` is empty.
   * Defaults to "No scopes recorded".
   */
  emptyHint?: string;
  /**
   * `compact` (default) → `gap-1`. `comfortable` → `gap-2`.
   */
  density?: "compact" | "comfortable";
  className?: string;
}

const DEFAULT_EMPTY_HINT = "No scopes recorded";

/**
 * Renders an array of OAuth scopes as flex-wrapped `<ScopeChip>` atoms.
 *
 * Order is preserved verbatim from the input array — callers control any
 * sort (e.g. granted-first, alphabetical). On empty, falls back to an
 * `<EmptyCell>` paired with `emptyHint` text (or a neutral default).
 */
export function ScopeList({
  scopes,
  emptyHint,
  density = "compact",
  className,
}: ScopeListProps) {
  if (scopes.length === 0) {
    return (
      <div
        role="list"
        aria-label="OAuth scopes"
        aria-live="polite"
        className={cn("flex items-center gap-2", className)}
      >
        <EmptyCell />
        <span
          style={{
            fontSize: "0.75rem",
            color: "hsl(var(--muted-foreground))",
          }}
        >
          {emptyHint ?? DEFAULT_EMPTY_HINT}
        </span>
      </div>
    );
  }

  const gapClass = density === "comfortable" ? "gap-2" : "gap-1";

  return (
    <div
      role="list"
      aria-label="OAuth scopes"
      className={cn("flex flex-wrap items-center", gapClass, className)}
    >
      {scopes.map((scope) => (
        <div role="listitem" key={scope.key}>
          <ScopeChip
            label={scope.label}
            icon={scope.icon}
            granted={scope.granted}
          />
        </div>
      ))}
    </div>
  );
}
