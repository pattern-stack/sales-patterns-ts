import { useMemo } from "react";
import { Card } from "../atoms/Card";
import { T } from "../atoms/tokens";
import { ConnectionCard } from "../molecules/ConnectionCard";
import type {
  IntegrationStatus,
  IntegrationSummary,
  ProviderRegistryEntry,
} from "../features/auth/types";

/**
 * Canonical category section order. Categories not listed here are appended
 * alphabetically after the canonical ones (defensive — the registry currently
 * only emits values from this set).
 */
export const CATEGORY_ORDER = [
  "crm",
  "email",
  "calendar",
  "transcripts",
  "comms",
  "docs",
] as const;

export type ConnectionGroupBy = "category" | "status" | "none";
export type ConnectionLayout = "grid" | "list";

export interface ConnectionGridProps {
  providers: ProviderRegistryEntry[];
  integrationsByProvider: Map<string, IntegrationSummary>;
  onConnect: (provider: string) => void;
  onManage: (integrationId: string) => void;
  onReconnect: (integrationId: string) => void;
  groupBy?: ConnectionGroupBy;
  /** `"grid"` (default): 3-col responsive grid. `"list"`: single column,
   * full-width rows. Use `"list"` when descriptions deserve full reading
   * width and the page hosts <10 integrations per category. */
  layout?: ConnectionLayout;
}

interface Section {
  key: string;
  label: string;
  providers: ProviderRegistryEntry[];
}

const CATEGORY_LABELS: Record<string, string> = {
  crm: "CRM",
  email: "Email",
  calendar: "Calendar",
  transcripts: "Transcripts",
  comms: "Comms",
  docs: "Docs",
};

const STATUS_SECTIONS: Array<{ key: string; label: string; match: (s: IntegrationStatus | null) => boolean }> = [
  {
    key: "requires_reauth",
    label: "Action required",
    match: (s) => s === "requires_reauth",
  },
  {
    key: "connected",
    label: "Connected",
    match: (s) => s === "connected",
  },
  {
    key: "disconnected",
    label: "Not connected",
    match: (s) => s === null || s === "disconnected" || s === "refreshing" || s === "error",
  },
];

/** Within a section, requires_reauth floats first, then connected, then others. */
function statusSortRank(status: IntegrationStatus | null): number {
  if (status === "requires_reauth") return 0;
  if (status === "connected") return 1;
  return 2;
}

function sortWithinSection(
  providers: ProviderRegistryEntry[],
  integrationsByProvider: Map<string, IntegrationSummary>,
): ProviderRegistryEntry[] {
  return [...providers].sort((a, b) => {
    const sa = integrationsByProvider.get(a.key)?.status ?? null;
    const sb = integrationsByProvider.get(b.key)?.status ?? null;
    return statusSortRank(sa) - statusSortRank(sb);
  });
}

function buildSections(
  providers: ProviderRegistryEntry[],
  integrationsByProvider: Map<string, IntegrationSummary>,
  groupBy: ConnectionGroupBy,
): Section[] {
  if (groupBy === "none") {
    return [{ key: "all", label: "All integrations", providers }];
  }

  if (groupBy === "status") {
    return STATUS_SECTIONS.map((spec) => {
      const matched = providers.filter((p) => {
        const status = integrationsByProvider.get(p.key)?.status ?? null;
        return spec.match(status);
      });
      return { key: spec.key, label: spec.label, providers: matched };
    }).filter((s) => s.providers.length > 0);
  }

  // groupBy === "category"
  const byCategory = new Map<string, ProviderRegistryEntry[]>();
  for (const p of providers) {
    const list = byCategory.get(p.category) ?? [];
    list.push(p);
    byCategory.set(p.category, list);
  }

  const orderedKeys: string[] = [];
  for (const key of CATEGORY_ORDER) {
    if (byCategory.has(key)) orderedKeys.push(key);
  }
  // Append any categories not in the canonical list (defensive).
  const extras = [...byCategory.keys()]
    .filter((k) => !orderedKeys.includes(k))
    .sort();
  orderedKeys.push(...extras);

  return orderedKeys.map((key) => {
    const list = byCategory.get(key) ?? [];
    const sorted = sortWithinSection(list, integrationsByProvider);
    return {
      key,
      label: CATEGORY_LABELS[key] ?? key,
      providers: sorted,
    };
  });
}

export function ConnectionGrid({
  providers,
  integrationsByProvider,
  onConnect,
  onManage,
  onReconnect,
  groupBy = "category",
  layout = "grid",
}: ConnectionGridProps) {
  const sections = useMemo(
    () => buildSections(providers, integrationsByProvider, groupBy),
    [providers, integrationsByProvider, groupBy],
  );

  if (providers.length === 0) {
    return (
      <div data-testid="connection-grid" data-group-by={groupBy}>
        <Card>
          <div
            data-testid="connection-grid-empty"
            style={{
              fontFamily: T.font.sans,
              fontSize: T.fz.base,
              color: "hsl(var(--muted-foreground))",
              textAlign: "center",
              padding: "var(--space-6) var(--space-4)",
            }}
          >
            No integrations yet
          </div>
        </Card>
      </div>
    );
  }

  return (
    <div
      data-testid="connection-grid"
      data-group-by={groupBy}
      style={{ display: "flex", flexDirection: "column", gap: "var(--space-6)" }}
    >
      {sections.map((section) => (
        <section
          key={section.key}
          data-testid="connection-grid-section"
          data-section-key={section.key}
        >
          <h3
            data-testid="connection-grid-section-header"
            style={{
              fontFamily: T.font.sans,
              fontSize: T.fz.small,
              fontWeight: 600,
              color: "hsl(var(--muted-foreground))",
              textTransform: "uppercase",
              letterSpacing: "0.04em",
              margin: 0,
              marginBottom: "var(--space-3)",
            }}
          >
            {section.label} · {section.providers.length}
          </h3>
          <div
            className={
              layout === "list"
                ? "grid grid-cols-1"
                : "grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3"
            }
            style={{ gap: layout === "list" ? "var(--space-3)" : "var(--space-4)" }}
            data-layout={layout}
          >
            {section.providers.map((provider) => {
              const integration =
                integrationsByProvider.get(provider.key) ?? null;
              return (
                <ConnectionCard
                  key={provider.key}
                  provider={provider}
                  integration={integration}
                  onConnect={() => onConnect(provider.key)}
                  onManage={() =>
                    integration && onManage(integration.id)
                  }
                  onReconnect={() =>
                    integration && onReconnect(integration.id)
                  }
                />
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}
