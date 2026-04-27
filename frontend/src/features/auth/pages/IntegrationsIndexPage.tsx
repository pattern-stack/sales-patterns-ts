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
import { DashboardTemplate } from "@pattern-stack/frontend-patterns";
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
    <DashboardTemplate
      title="Integrations"
      description="Connect your CRM, calendar, and meeting tools."
    >
      <div data-testid="integrations-index-page">
        <ConnectionGrid
          providers={providers}
          integrationsByProvider={integrationsByProvider}
          groupBy="category"
          layout="list"
          onConnect={(provider) =>
            navigate(`/auth/oauth/start?provider=${encodeURIComponent(provider)}`)
          }
          onManage={(integrationId) =>
            navigate(`/settings/integrations/${integrationId}`)
          }
          onReconnect={(integrationId) => reconnect.mutate(integrationId)}
        />
      </div>
    </DashboardTemplate>
  );
}
