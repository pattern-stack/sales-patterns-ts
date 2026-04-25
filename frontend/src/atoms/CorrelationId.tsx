import { cn } from "@pattern-stack/frontend-patterns";
import type { KeyboardEvent } from "react";

export interface CorrelationIdProps {
  rootRunId: string;
  onOpen?: (rootRunId: string) => void;
  truncate?: number;
  className?: string;
}

/**
 * @deprecated Use the `ID` atom from Phase 1. Remove after Phase 3 (Jobs page refactor).
 *
 * Displays a correlation trace handle. The underlying primitive is a
 * `rootRunId` UUID (upstream codegen-patterns convention, see
 * parent spec §3). The visual "corr" prefix is a LABEL only — not part
 * of the id passed to `onOpen`.
 */
export function CorrelationId({
  rootRunId,
  onOpen,
  truncate = 8,
  className,
}: CorrelationIdProps) {
  const shortId = rootRunId.slice(0, truncate);
  const display = `corr ${shortId}…`;

  if (!onOpen) {
    return (
      <code
        aria-label={rootRunId}
        title={rootRunId}
        className={cn(
          "inline-block font-mono text-xs text-muted-foreground",
          className,
        )}
      >
        {display}
      </code>
    );
  }

  const handleClick = () => onOpen(rootRunId);
  const handleKey = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      onOpen(rootRunId);
    }
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      onKeyDown={handleKey}
      aria-label={`Open correlation trace for run ${rootRunId}`}
      title={rootRunId}
      className={cn(
        "inline-flex font-mono text-xs text-primary hover:underline focus:outline-none focus:ring-2 focus:ring-ring rounded",
        className,
      )}
    >
      {display}
    </button>
  );
}
