import { useState } from "react";
import { T } from "../../atoms/tokens";

export interface CodeSnippetProps {
  code: string;
}

export function CodeSnippet({ code }: CodeSnippetProps) {
  const [copied, setCopied] = useState(false);

  function handleCopy() {
    navigator.clipboard.writeText(code).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    });
  }

  return (
    <div style={{ position: "relative" }}>
      <pre
        style={{
          margin: 0,
          padding: "var(--space-3) var(--space-4)",
          background: "hsl(var(--muted))",
          border: "1px solid hsl(var(--border))",
          borderRadius: "var(--radius-md)",
          fontFamily: T.font.mono,
          fontSize: T.fz.tiny,
          color: "hsl(var(--foreground))",
          overflowX: "auto",
          lineHeight: 1.6,
          whiteSpace: "pre-wrap",
          wordBreak: "break-all",
        }}
      >
        <code>{code}</code>
      </pre>
      <button
        type="button"
        onClick={handleCopy}
        style={{
          position: "absolute",
          top: "var(--space-2)",
          right: "var(--space-2)",
          fontFamily: T.font.mono,
          fontSize: T.fz.micro,
          background: "hsl(var(--card))",
          border: "1px solid hsl(var(--border))",
          borderRadius: "var(--radius-sm)",
          padding: "2px 6px",
          cursor: "pointer",
          color: "hsl(var(--muted-foreground))",
        }}
      >
        {copied ? "copied!" : "copy"}
      </button>
    </div>
  );
}
