import type { ReactNode } from "react";
import { Chip } from "../../atoms/Chip";
import { PoolChip } from "../../atoms/PoolChip";
import { StatusBadge } from "../../atoms/StatusBadge";
import { StatusDot } from "../../atoms/StatusDot";
import { ID } from "../../atoms/ID";
import { Timestamp } from "../../atoms/Timestamp";
import { EmptyCell } from "../../atoms/EmptyCell";
import { Hand } from "../../atoms/Hand";
import { Card } from "../../atoms/Card";
import { KV } from "../../atoms/KV";
import { Sparkline } from "../../atoms/Sparkline";
import { Row } from "../../atoms/Row";
import { POOL_IDS } from "../../atoms/pool-tokens";
import type { StatusVariant } from "../../atoms/tokens";

export interface ShowcaseSection {
  id: string;
  title: string;
  code: string;
  render: () => ReactNode;
}

const ALL_STATUSES: StatusVariant[] = [
  "pending", "running", "waiting", "completed", "failed", "timed_out", "canceled",
];

const DEMO_DATE = new Date(Date.now() - 2 * 60 * 60 * 1000); // ~2h ago

export const sections: ShowcaseSection[] = [
  {
    id: "chip",
    title: "Chip",
    code: `<Chip bgColor="hsl(var(--status-running-bg))" inkColor="hsl(var(--status-running-ink))" size="md">
  Running
</Chip>
<Chip bgColor="hsl(var(--status-running-bg))" inkColor="hsl(var(--status-running-ink))" size="md" active>
  Active
</Chip>
<Chip bgColor="hsl(var(--status-timed_out-bg))" inkColor="hsl(var(--status-timed_out-ink))" size="md" hatched>
  Hatched
</Chip>`,
    render: () => (
      <div style={{ display: "flex", flexWrap: "wrap", gap: "var(--space-2)" }}>
        {(["sm", "md", "lg"] as const).map((size) => (
          <div key={size} style={{ display: "flex", gap: "var(--space-2)", alignItems: "center" }}>
            <Chip bgColor="hsl(var(--status-running-bg))" inkColor="hsl(var(--status-running-ink))" size={size}>
              {size} plain
            </Chip>
            <Chip bgColor="hsl(var(--status-running-bg))" inkColor="hsl(var(--status-running-ink))" size={size} active>
              {size} active
            </Chip>
            <Chip bgColor="hsl(var(--status-timed_out-bg))" inkColor="hsl(var(--status-timed_out-ink))" size={size} hatched>
              {size} hatched
            </Chip>
          </div>
        ))}
      </div>
    ),
  },
  {
    id: "pool-chip",
    title: "PoolChip",
    code: `<PoolChip pool="events_inbound" size="sm" />
<PoolChip pool="crm_sync" size="md" active />
<PoolChip pool="batch" size="lg" />`,
    render: () => (
      <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-2)" }}>
        <div style={{ display: "flex", flexWrap: "wrap", gap: "var(--space-2)" }}>
          {POOL_IDS.map((pool) => (
            <PoolChip key={pool} pool={pool} size="sm" />
          ))}
        </div>
        <div style={{ display: "flex", gap: "var(--space-2)", alignItems: "center" }}>
          <PoolChip pool="events_inbound" size="sm" />
          <PoolChip pool="events_inbound" size="md" />
          <PoolChip pool="events_inbound" size="lg" />
          <PoolChip pool="events_inbound" size="sm" active />
        </div>
      </div>
    ),
  },
  {
    id: "status-badge",
    title: "StatusBadge",
    code: `<StatusBadge status="pending" size="sm" />
<StatusBadge status="running" size="md" withDot />
<StatusBadge status="timed_out" size="sm" />`,
    render: () => (
      <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-2)" }}>
        <div style={{ display: "flex", flexWrap: "wrap", gap: "var(--space-2)" }}>
          {ALL_STATUSES.map((s) => (
            <StatusBadge key={s} status={s} size="sm" />
          ))}
        </div>
        <div style={{ display: "flex", gap: "var(--space-2)", alignItems: "center" }}>
          <StatusBadge status="running" size="md" withDot />
          <StatusBadge status="timed_out" size="md" />
        </div>
      </div>
    ),
  },
  {
    id: "status-dot",
    title: "StatusDot",
    code: `<StatusDot status="pending" />
<StatusDot status="running" pulse />
<StatusDot status="failed" size="md" />`,
    render: () => (
      <div style={{ display: "flex", flexWrap: "wrap", gap: "var(--space-3)", alignItems: "center" }}>
        {ALL_STATUSES.map((s) => (
          <div key={s} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "var(--space-1)" }}>
            <StatusDot status={s} size="md" />
            <span style={{ fontSize: "10px", color: "hsl(var(--muted-foreground))" }}>{s}</span>
          </div>
        ))}
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "var(--space-1)" }}>
          <StatusDot status="running" size="md" pulse />
          <span style={{ fontSize: "10px", color: "hsl(var(--muted-foreground))" }}>pulse</span>
        </div>
      </div>
    ),
  },
  {
    id: "id",
    title: "ID",
    code: `<ID value="job_abc123def456" />
<ID value="job_abc123def456" muted />
<ID value="abc123def456" copyable />
<ID value="rawid" copyable={false} />`,
    render: () => (
      <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-2)" }}>
        <div style={{ display: "flex", gap: "var(--space-4)", alignItems: "center" }}>
          <ID value="job_abc123def456" />
          <ID value="job_abc123def456" muted />
          <ID value="abc123def456" />
          <ID value="rawid" copyable={false} />
        </div>
      </div>
    ),
  },
  {
    id: "timestamp",
    title: "Timestamp",
    code: `<Timestamp value={twoHoursAgo} format="relative" />
<Timestamp value={twoHoursAgo} format="absolute" />
<Timestamp value={twoHoursAgo} format="both" />`,
    render: () => (
      <div style={{ display: "flex", gap: "var(--space-4)", alignItems: "center" }}>
        <Timestamp value={DEMO_DATE} format="relative" />
        <Timestamp value={DEMO_DATE} format="absolute" />
        <Timestamp value={DEMO_DATE} format="both" />
      </div>
    ),
  },
  {
    id: "empty-cell",
    title: "EmptyCell",
    code: `<EmptyCell />`,
    render: () => (
      <div style={{ display: "flex", alignItems: "center", gap: "var(--space-2)" }}>
        <span style={{ fontSize: "11px", color: "hsl(var(--muted-foreground))" }}>No value:</span>
        <EmptyCell />
      </div>
    ),
  },
  {
    id: "hand",
    title: "Hand",
    code: `<Hand size={14}>Note in the margin</Hand>
<Hand size={16}>Default accent</Hand>
<Hand size={20} color="hsl(var(--accent))">Large accent</Hand>`,
    render: () => (
      <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-2)" }}>
        <Hand size={14}>Note in the margin</Hand>
        <Hand size={16}>Default accent text</Hand>
        <Hand size={20} color="hsl(var(--accent))">Large accent color</Hand>
      </div>
    ),
  },
  {
    id: "card",
    title: "Card",
    code: `<Card>No header card</Card>
<Card title="Card Title" subtitle="mono subtitle" headerRight={<span>action</span>}>
  Body content
</Card>
<Card noPad title="No Pad">...</Card>`,
    render: () => (
      <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-4)" }}>
        <Card>
          <span style={{ fontSize: "12px" }}>No header — just a bordered surface with paper feel.</span>
        </Card>
        <Card
          title="Card with Header"
          subtitle="mono-11px subtitle"
          headerRight={<span style={{ fontSize: "11px", color: "hsl(var(--muted-foreground))" }}>action</span>}
        >
          <span style={{ fontSize: "12px" }}>Body content at var(--space-4) padding.</span>
        </Card>
        <Card noPad title="noPad card">
          <div style={{ padding: "var(--space-2) var(--space-4)", borderTop: "1px solid hsl(var(--border))", fontSize: "11px" }}>
            No padding body — organism owns spacing.
          </div>
        </Card>
      </div>
    ),
  },
  {
    id: "kv",
    title: "KV",
    code: `<KV rows={[
  ["Job ID", "job_abc123"],
  ["Pool", "crm_sync"],
  ["Status", "running"],
  ["Duration", "1.2s"],
  ["Created", "2h ago"],
]} />`,
    render: () => (
      <div style={{ display: "flex", gap: "var(--space-6)" }}>
        <KV
          rows={[
            ["Job ID", "job_abc123def"],
            ["Pool", "crm_sync"],
            ["Status", "running"],
            ["Duration", "1.2s"],
            ["Created", "2h ago"],
          ]}
        />
        <KV
          labelWidth={80}
          rows={[
            ["ID", "short label"],
            ["Pool", "crm_sync"],
            ["Status", "completed"],
            ["Duration", "0.4s"],
            ["Created", "5m ago"],
          ]}
        />
      </div>
    ),
  },
  {
    id: "sparkline",
    title: "Sparkline",
    code: `<Sparkline data={[2,5,3,8,6,9,7,10]} />
<Sparkline data={[2,5,3,8,6,9,7,10]} fill="hsl(var(--primary)/0.15)" markLast />
<Sparkline data={[5,5,5,5]} />
<Sparkline data={[7]} />`,
    render: () => (
      <div style={{ display: "flex", gap: "var(--space-6)", alignItems: "center" }}>
        <div>
          <div style={{ fontSize: "10px", color: "hsl(var(--muted-foreground))", marginBottom: "4px" }}>line only</div>
          <Sparkline data={[2, 5, 3, 8, 6, 9, 7, 10]} />
        </div>
        <div>
          <div style={{ fontSize: "10px", color: "hsl(var(--muted-foreground))", marginBottom: "4px" }}>fill + markLast</div>
          <Sparkline data={[2, 5, 3, 8, 6, 9, 7, 10]} fill="hsl(var(--primary) / 0.15)" markLast color="hsl(var(--primary))" />
        </div>
        <div>
          <div style={{ fontSize: "10px", color: "hsl(var(--muted-foreground))", marginBottom: "4px" }}>flat data</div>
          <Sparkline data={[5, 5, 5, 5]} />
        </div>
        <div>
          <div style={{ fontSize: "10px", color: "hsl(var(--muted-foreground))", marginBottom: "4px" }}>single point</div>
          <Sparkline data={[7]} />
        </div>
      </div>
    ),
  },
  {
    id: "row",
    title: "Row",
    code: `<Row>Default row — no interaction</Row>
<Row onClick={() => {}}>Clickable row — hover to see bg shift</Row>
<Row selected onClick={() => {}}>Selected row with accent border</Row>
<Row selected accentColor="hsl(var(--accent))" onClick={() => {}}>
  Selected with accent color
</Row>`,
    render: () => (
      <div
        style={{
          border: "1px solid hsl(var(--border))",
          borderRadius: "var(--radius-md)",
          overflow: "hidden",
          background: "hsl(var(--card))",
        }}
      >
        <Row>
          <span style={{ fontSize: "12px", color: "hsl(var(--muted-foreground))" }}>Default — no onClick</span>
        </Row>
        <Row onClick={() => undefined}>
          <span style={{ fontSize: "12px" }}>Clickable — hover to see bg shift</span>
        </Row>
        <Row selected onClick={() => undefined}>
          <span style={{ fontSize: "12px" }}>Selected — accent border-left + muted bg</span>
        </Row>
        <Row selected accentColor="hsl(var(--accent))" onClick={() => undefined}>
          <span style={{ fontSize: "12px" }}>Selected with accentColor override</span>
        </Row>
      </div>
    ),
  },
];
