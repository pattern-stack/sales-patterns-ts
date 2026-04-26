import { useState } from "react";
import { cn } from "@pattern-stack/frontend-patterns";
import { T } from "./tokens";

export interface IDProps {
  value: string;
  truncate?: number;  // when provided, char-clips; when omitted, CSS ellipsis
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
  truncate,
  copyable = true,
  muted = false,
  className,
}: IDProps) {
  const [copied, setCopied] = useState(false);

  const display = truncate !== undefined && value.length > truncate ? truncateId(value, truncate) : value;

  function handleCopy() {
    if (!copyable) return;
    navigator.clipboard.writeText(value).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    });
  }

  const baseStyle: React.CSSProperties = {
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
  };

  const ellipsisStyle = truncate === undefined ? {
    whiteSpace: "nowrap" as const,
    overflow: "hidden",
    textOverflow: "ellipsis",
    display: "inline-block",
    maxWidth: "100%",
    verticalAlign: "bottom" as const,
  } : {};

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
        ...baseStyle,
        ...ellipsisStyle,
      }}
    >
      {copied ? "copied!" : display}
    </code>
  );
}
