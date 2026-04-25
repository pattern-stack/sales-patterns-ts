import { cn } from "@pattern-stack/frontend-patterns";
import { useCallback } from "react";

export interface IdTagProps {
  id: string;
  prefix?: string;
  truncate?: number;
  copyable?: boolean;
  className?: string;
}

function parseId(
  id: string,
  prefixOverride: string | undefined,
  truncate: number,
): { prefix: string | null; suffix: string } {
  if (prefixOverride !== undefined) {
    return { prefix: prefixOverride, suffix: id.slice(0, truncate) };
  }
  const underscore = id.indexOf("_");
  if (underscore === -1) {
    return { prefix: null, suffix: id.slice(0, truncate) };
  }
  return {
    prefix: id.slice(0, underscore),
    suffix: id.slice(underscore + 1, underscore + 1 + truncate),
  };
}

/** @deprecated Use the `ID` atom from Phase 1. Remove after Phase 3 (Jobs page refactor). */
export function IdTag({
  id,
  prefix,
  truncate = 8,
  copyable = true,
  className,
}: IdTagProps) {
  const { prefix: resolvedPrefix, suffix } = parseId(id, prefix, truncate);
  const display = resolvedPrefix ? `${resolvedPrefix}_${suffix}…` : `${suffix}…`;

  const handleCopy = useCallback(() => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      void navigator.clipboard.writeText(id);
    }
  }, [id]);

  if (!copyable) {
    return (
      <code
        aria-label={id}
        title={id}
        className={cn(
          "inline-block font-mono text-xs bg-muted text-muted-foreground px-2 py-0.5 rounded",
          className,
        )}
      >
        {display}
      </code>
    );
  }

  return (
    <button
      type="button"
      onClick={handleCopy}
      aria-label={`Copy ${id}`}
      title={id}
      className={cn(
        "inline-flex font-mono text-xs bg-muted text-muted-foreground px-2 py-0.5 rounded hover:bg-muted/80 focus:outline-none focus:ring-2 focus:ring-ring",
        className,
      )}
    >
      {display}
    </button>
  );
}
