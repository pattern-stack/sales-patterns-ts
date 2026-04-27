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
// AUTH feature primitives (Wave A/B/C — feat/auth-foundation)
import { ProviderIcon } from "../../atoms/ProviderIcon";
import { ScopeChip } from "../../atoms/ScopeChip";
import { ConnectionStatusBadge } from "../../molecules/ConnectionStatusBadge";
import { ScopeList } from "../../molecules/ScopeList";
import { ConnectionCard } from "../../molecules/ConnectionCard";
import { ConnectionGrid } from "../../organisms/ConnectionGrid";
import { ReauthBanner } from "../../organisms/ReauthBanner";
import { PROVIDER_REGISTRY } from "../../features/auth/provider-registry";
import { STUB_INTEGRATIONS } from "../../features/auth/__fixtures__/stub-data";
import type { IntegrationStatus, IntegrationSummary } from "../../features/auth/types";
import { Eye, Pencil, Calendar, Database, RefreshCw } from "lucide-react";

export interface ShowcaseSection {
  id: string;
  title: string;
  code: string;
  render: () => ReactNode;
  /** When true, the render slot stacks above the code (full-width). Use for
   * full-width organisms (e.g. ConnectionGrid) that get squeezed in the
   * default side-by-side render+code layout. */
  fullWidth?: boolean;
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

  // ── AUTH feature primitives (Wave A/B/C) ───────────────────────────────────
  {
    id: "auth-provider-icon",
    title: "AUTH · ProviderIcon",
    code: `<ProviderIcon provider="salesforce-crm" size={32} />
<ProviderIcon provider="hubspot-crm" size={20} monochrome />`,
    render: () => (
      <div style={{ display: "flex", flexWrap: "wrap", gap: "var(--space-3)", alignItems: "center" }}>
        {Object.keys(PROVIDER_REGISTRY).map((key) =>
          ([16, 20, 24, 32] as const).map((size) => (
            <ProviderIcon key={`${key}-${size}`} provider={key} size={size} />
          )),
        )}
        <span style={{ width: "1px", background: "hsl(var(--border))", alignSelf: "stretch" }} />
        <span style={{ fontSize: "11px", color: "hsl(var(--muted-foreground))" }}>monochrome:</span>
        {Object.keys(PROVIDER_REGISTRY).map((key) => (
          <ProviderIcon key={`${key}-mono`} provider={key} size={24} monochrome />
        ))}
      </div>
    ),
  },
  {
    id: "auth-scope-chip",
    title: "AUTH · ScopeChip",
    code: `<ScopeChip label="Read accounts" icon={Eye} />
<ScopeChip label="Write opportunities" icon={Pencil} granted={false} />`,
    render: () => (
      <div style={{ display: "flex", flexWrap: "wrap", gap: "var(--space-2)" }}>
        <ScopeChip label="Read accounts" icon={Eye} />
        <ScopeChip label="Read meetings" icon={Calendar} />
        <ScopeChip label="Write opportunities" icon={Pencil} />
        <ScopeChip label="Bulk export" icon={Database} />
        <ScopeChip label="Refresh token" icon={RefreshCw} />
        <ScopeChip label="Pending consent" icon={Eye} granted={false} />
        <ScopeChip label="No icon" />
        <ScopeChip label="medium size" icon={Eye} size="md" />
      </div>
    ),
  },
  {
    id: "auth-connection-status-badge",
    title: "AUTH · ConnectionStatusBadge",
    code: `<ConnectionStatusBadge status="connected" lastRefreshedAt={iso} />`,
    render: () => {
      const allStatuses: IntegrationStatus[] = [
        "connected", "requires_reauth", "disconnected", "refreshing", "error",
      ];
      return (
        <div style={{ display: "flex", flexWrap: "wrap", gap: "var(--space-2)" }}>
          {allStatuses.map((s) => (
            <ConnectionStatusBadge
              key={s}
              status={s}
              lastRefreshedAt={DEMO_DATE.toISOString()}
            />
          ))}
        </div>
      );
    },
  },
  {
    id: "auth-scope-list",
    title: "AUTH · ScopeList",
    code: `<ScopeList scopes={[{ key, label, icon, granted }]} density="comfortable" />`,
    render: () => (
      <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-3)" }}>
        <ScopeList
          scopes={[
            { key: "accounts.read", label: "Read accounts", icon: Eye, granted: true },
            { key: "deals.write", label: "Write deals", icon: Pencil, granted: true },
            { key: "calendar.read", label: "Read meetings", icon: Calendar, granted: false },
          ]}
          density="comfortable"
        />
        <ScopeList scopes={[]} emptyHint="No scopes recorded — reconnect to refresh" />
      </div>
    ),
  },
  {
    id: "auth-connection-card",
    title: "AUTH · ConnectionCard",
    code: `<ConnectionCard provider={...} integration={...} onConnect={...} />`,
    render: () => {
      const integrationsByProvider = new Map(STUB_INTEGRATIONS.map((i) => [i.provider, i]));
      return (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: "var(--space-3)" }}>
          {Object.values(PROVIDER_REGISTRY).map((provider) => (
            <ConnectionCard
              key={provider.key}
              provider={provider}
              integration={integrationsByProvider.get(provider.key) ?? null}
              onConnect={() => undefined}
              onManage={() => undefined}
              onReconnect={() => undefined}
            />
          ))}
        </div>
      );
    },
  },
  {
    id: "auth-connection-grid",
    title: "AUTH · ConnectionGrid (groupBy=category, default)",
    code: `<ConnectionGrid providers={...} integrationsByProvider={Map} groupBy="category" />`,
    fullWidth: true,
    render: () => {
      const integrationsByProvider = new Map<string, IntegrationSummary>(
        STUB_INTEGRATIONS.map((i) => [i.provider, i]),
      );
      return (
        <ConnectionGrid
          providers={Object.values(PROVIDER_REGISTRY)}
          integrationsByProvider={integrationsByProvider}
          onConnect={() => undefined}
          onManage={() => undefined}
          onReconnect={() => undefined}
        />
      );
    },
  },
  {
    id: "auth-reauth-banner",
    title: "AUTH · ReauthBanner",
    code: `<ReauthBanner brokenIntegrations={[{ integrationId, provider, reason }]} onReconnect={...} />`,
    fullWidth: true,
    render: () => {
      const broken = STUB_INTEGRATIONS
        .filter((i) => i.status === "requires_reauth")
        .map((i) => ({
          integrationId: i.id,
          provider: PROVIDER_REGISTRY[i.provider]!,
          reason: "invalid_grant" as const,
          sinceAt: i.lastRefreshedAt ?? undefined,
        }));
      return (
        <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-3)" }}>
          <ReauthBanner brokenIntegrations={broken} onReconnect={() => undefined} onDismiss={() => undefined} />
          <ReauthBanner
            brokenIntegrations={[
              ...broken,
              {
                integrationId: "fake-2",
                provider: PROVIDER_REGISTRY["salesforce-crm"]!,
                reason: "revoked",
                sinceAt: DEMO_DATE.toISOString(),
              },
            ]}
            onReconnect={() => undefined}
            onDismiss={() => undefined}
          />
        </div>
      );
    },
  },
];
