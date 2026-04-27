/**
 * AUTH-9 — `/settings/integrations` index page.
 *
 * Composition only:
 *   - 5-line inline page header (DESIGN-5 owns the future shared `PageHeader`).
 *   - `<ConnectionGrid groupBy="category">` driven by `useIntegrations()` stub data.
 *
 * No new molecules/atoms. CTA wiring:
 *   - onConnect(provider)  → /auth/oauth/start?provider=<provider>
 *   - onManage(id)         → /settings/integrations/<id>
 *   - onReconnect(id)      → useReconnect().mutate(id)
 */

import { useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { T } from "../../../atoms/tokens";
import { ConnectionGrid } from "../../../organisms/ConnectionGrid";
import { PROVIDER_REGISTRY } from "../provider-registry";
import { useIntegrations } from "../hooks/use-integrations";
import { useReconnect } from "../hooks/use-reconnect";
import type { IntegrationSummary } from "../types";

export function IntegrationsIndexPage() {
  const navigate = useNavigate();
  const { data } = useIntegrations();
  const reconnect = useReconnect();

  const integrationsByProvider = useMemo(() => {
    const map = new Map<string, IntegrationSummary>();
    for (const integration of data ?? []) {
      // First write wins — registry/page show one card per provider key.
      if (!map.has(integration.provider)) {
        map.set(integration.provider, integration);
      }
    }
    return map;
  }, [data]);

  const providers = useMemo(() => Object.values(PROVIDER_REGISTRY), []);

  return (
    <div
      data-testid="integrations-index-page"
      style={{
        display: "flex",
        flexDirection: "column",
        gap: "var(--space-6)",
        padding: "var(--space-6) var(--space-4)",
      }}
    >
      <header
        data-testid="integrations-page-header"
        style={{ display: "flex", flexDirection: "column", gap: "var(--space-1)" }}
      >
        <h1
          style={{
            fontFamily: T.font.serif,
            fontSize: T.fz.xxl,
            lineHeight: T.lh.tight,
            margin: 0,
          }}
        >
          Integrations
        </h1>
        <p
          style={{
            fontFamily: T.font.sans,
            fontSize: T.fz.base,
            color: "hsl(var(--muted-foreground))",
            margin: 0,
          }}
        >
          Connect your CRM, calendar, and meeting tools.
        </p>
      </header>

      <ConnectionGrid
        providers={providers}
        integrationsByProvider={integrationsByProvider}
        groupBy="category"
        onConnect={(provider) =>
          navigate(`/auth/oauth/start?provider=${encodeURIComponent(provider)}`)
        }
        onManage={(integrationId) =>
          navigate(`/settings/integrations/${integrationId}`)
        }
        onReconnect={(integrationId) => reconnect.mutate(integrationId)}
      />
    </div>
  );
}
