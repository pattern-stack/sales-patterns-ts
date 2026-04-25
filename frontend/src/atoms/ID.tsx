import { useState } from "react";
import { cn } from "@pattern-stack/frontend-patterns";
import { T } from "./tokens";

export interface IDProps {
  value: string;
  truncate?: number;  // default 8
  copyable?: boolean; // default true
  muted?: boolean;
  className?: string;
}

function truncateId(value: string, truncate: number): string {
  const underscoreIdx = value.indexOf("_");
  if (underscoreIdx !== -1 && underscoreIdx < truncate) {
    const prefix = value.slice(0, underscoreIdx + 1);
    const rest = value.slice(underscoreIdx + 1, underscoreIdx + 1 + truncate);
    return `${prefix}${rest}`;
  }
  return value.slice(0, truncate);
}

export function ID({
  value,
  truncate = 8,
  copyable = true,
  muted = false,
  className,
}: IDProps) {
  const [copied, setCopied] = useState(false);

  const display = value.length > truncate ? truncateId(value, truncate) : value;

  function handleCopy() {
    if (!copyable) return;
    navigator.clipboard.writeText(value).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    });
  }

  return (
    <code
      role={copyable ? "button" : undefined}
      tabIndex={copyable ? 0 : undefined}
      title={value}
      onClick={copyable ? handleCopy : undefined}
      onKeyDown={
        copyable
          ? (e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                handleCopy();
              }
            }
          : undefined
      }
      className={cn(className)}
      style={{
        fontFamily: T.font.mono,
        fontSize: T.fz.tiny,
        color: muted
          ? "hsl(var(--muted-foreground))"
          : "hsl(var(--foreground))",
        cursor: copyable ? "pointer" : "default",
        border: "none",
        borderBottom: copyable
          ? copied
            ? "1px dotted hsl(var(--primary))"
            : "1px dotted hsl(var(--muted-foreground))"
          : "none",
        userSelect: "all",
        textDecoration: "none",
        background: "transparent",
        padding: 0,
      }}
    >
      {copied ? "copied!" : display}
    </code>
  );
}
