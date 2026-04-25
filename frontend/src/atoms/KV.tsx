import { cn } from "@pattern-stack/frontend-patterns";
import { T } from "./tokens";

export interface KVProps {
  rows: Array<[label: React.ReactNode, value: React.ReactNode]>;
  labelWidth?: number; // px, default 110
  className?: string;
}

export function KV({ rows, labelWidth = 110, className }: KVProps) {
  return (
    <dl
      className={cn(className)}
      style={{
        display: "grid",
        gridTemplateColumns: `${labelWidth}px 1fr`,
        gap: `var(--space-1) var(--space-2)`,
        margin: 0,
        padding: 0,
        fontFamily: T.font.mono,
        fontSize: "11.5px",
      }}
    >
      {rows.map(([label, value], i) => (
        <div key={i} style={{ display: "contents" }}>
          <dt
            style={{
              color: "hsl(var(--muted-foreground))",
              whiteSpace: "nowrap",
              overflow: "hidden",
              textOverflow: "ellipsis",
              alignSelf: "baseline",
              margin: 0,
            }}
          >
            {label}
          </dt>
          <dd
            style={{
              color: "hsl(var(--foreground))",
              margin: 0,
              wordBreak: "break-all",
              alignSelf: "baseline",
            }}
          >
            {value}
          </dd>
        </div>
      ))}
    </dl>
  );
}
