/**
 * AUTH-10 — Per-integration manage page.
 *
 * Composition:
 *   [Back link → /settings/integrations]
 *   [ConnectionCard size="lg"]              ← hero
 *   [Card "Permissions"]   <ScopeList density="comfortable">
 *   [Card "Connection details"]  5 KV rows
 *   [Card "Danger zone"]   destructive Disconnect button
 *
 * Stub-data only. Hooks (`useIntegration`, `useDisconnect`, `useReconnect`)
 * will switch from synchronous fixture reads to react-query at backend
 * cutover; this component does not change.
 */

import {
  Calendar,
  Database,
  Eye,
  Pencil,
  RefreshCw,
  type LucideIcon,
} from "lucide-react";
import type { CSSProperties } from "react";
import { Link, useParams } from "react-router-dom";
import { Card, EmptyCell, KV, T, Timestamp } from "../../../atoms";
import { ConnectionCard, ScopeList } from "../../../molecules";
import {
  PROVIDER_REGISTRY,
  useDisconnect,
  useIntegration,
  useReconnect,
} from "..";
import type { IntegrationDetail, IntegrationDetailScope } from "../types";

// Map the wire-shape `icon` string → actual lucide component. Keep this list
// in sync with the icons referenced by `provider-registry.ts` scopes.
const ICON_MAP: Record<string, LucideIcon> = {
  Calendar,
  Database,
  Eye,
  Pencil,
  RefreshCw,
};

const AUTH_METHOD_LABEL: Record<IntegrationDetail["authMethod"], string> = {
  oauth2: "OAuth 2.0",
  api_key: "API Key",
  connected_app: "Connected App",
};

function resolveScopes(
  scopes: IntegrationDetailScope[],
): Array<{ key: string; label: string; icon?: LucideIcon; granted?: boolean }> {
  return scopes.map((s) => ({
    key: s.key,
    label: s.label,
    icon: s.icon ? ICON_MAP[s.icon] : undefined,
    granted: s.granted,
  }));
}

function PageShell({ children }: { children: React.ReactNode }) {
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap: "var(--space-4)",
        padding: "var(--space-4)",
        maxWidth: 880,
        margin: "0 auto",
      }}
    >
      {children}
    </div>
  );
}

function BackLink() {
  return (
    <Link
      to="/settings/integrations"
      data-testid="integration-detail-back"
      style={{
        fontFamily: T.font.sans,
        fontSize: T.fz.small,
        color: "hsl(var(--muted-foreground))",
        textDecoration: "none",
        display: "inline-flex",
        alignItems: "center",
        gap: "var(--space-1)",
        width: "fit-content",
      }}
    >
      <span aria-hidden="true">←</span>
      <span>Back to integrations</span>
    </Link>
  );
}

function destructiveButtonStyle(disabled: boolean): CSSProperties {
  return {
    fontFamily: T.font.sans,
    fontSize: T.fz.small,
    fontWeight: 600,
    padding: "var(--space-2) var(--space-4)",
    borderRadius: T.radius.md,
    cursor: disabled ? "not-allowed" : "pointer",
    opacity: disabled ? 0.5 : 1,
    background: "transparent",
    color: "hsl(var(--status-failed))",
    border: "1px solid hsl(var(--status-failed))",
    transition: `background ${T.motion.fast} ${T.motion.ease}`,
    width: "fit-content",
  };
}

function NotFound() {
  return (
    <PageShell>
      <BackLink />
      <Card title="Integration not found">
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "var(--space-2)",
            fontFamily: T.font.sans,
            fontSize: T.fz.small,
            color: "hsl(var(--muted-foreground))",
          }}
          data-testid="integration-detail-not-found"
        >
          <EmptyCell />
          <span>
            We couldn't find that integration. It may have been disconnected
            or the link is stale.
          </span>
        </div>
      </Card>
    </PageShell>
  );
}

function LoadingShell() {
  return (
    <PageShell>
      <BackLink />
      <Card>
        <div
          data-testid="integration-detail-loading"
          style={{
            display: "flex",
            alignItems: "center",
            gap: "var(--space-2)",
            fontFamily: T.font.sans,
            fontSize: T.fz.small,
            color: "hsl(var(--muted-foreground))",
          }}
        >
          <EmptyCell />
          <span>Loading integration…</span>
        </div>
      </Card>
    </PageShell>
  );
}

export function IntegrationDetailPage() {
  const params = useParams<{ id: string }>();
  const id = params.id;

  const { data: integration, isLoading } = useIntegration(id);
  const reconnect = useReconnect();
  const disconnect = useDisconnect();

  if (isLoading) {
    return <LoadingShell />;
  }

  if (!integration) {
    return <NotFound />;
  }

  const provider = PROVIDER_REGISTRY[integration.provider];
  if (!provider) {
    return <NotFound />;
  }

  const handleReconnect = () => {
    reconnect.mutate(integration.id);
  };

  const handleDisconnect = () => {
    if (window.confirm(`Disconnect ${provider.name}?`)) {
      disconnect.mutate(integration.id);
    }
  };

  const connectedAtLabel = integration.connectedAt ? (
    <Timestamp value={integration.connectedAt} format="absolute" />
  ) : (
    <EmptyCell />
  );

  const lastRefreshedLabel = integration.lastRefreshedAt ? (
    <Timestamp value={integration.lastRefreshedAt} format="relative" />
  ) : (
    <EmptyCell />
  );

  return (
    <PageShell>
      <BackLink />

      <ConnectionCard
        provider={provider}
        integration={integration}
        size="lg"
        onReconnect={handleReconnect}
      />

      <Card title="Permissions">
        <ScopeList
          density="comfortable"
          scopes={resolveScopes(integration.scopes)}
        />
      </Card>

      <Card title="Connection details">
        <KV
          rows={[
            ["Account", integration.externalAccountLabel ?? <EmptyCell />],
            ["Connected by", integration.connectedByEmail ?? <EmptyCell />],
            ["Connected at", connectedAtLabel],
            ["Last refreshed", lastRefreshedLabel],
            ["Auth method", AUTH_METHOD_LABEL[integration.authMethod]],
          ]}
        />
      </Card>

      <Card title="Danger zone">
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: "var(--space-2)",
          }}
        >
          <span
            style={{
              fontFamily: T.font.sans,
              fontSize: T.fz.small,
              color: "hsl(var(--muted-foreground))",
            }}
          >
            Disconnecting revokes stored credentials and stops sync. You can
            reconnect later, but historical sync state will not be replayed.
          </span>
          <button
            type="button"
            data-testid="integration-detail-disconnect"
            onClick={handleDisconnect}
            disabled={disconnect.isPending}
            style={destructiveButtonStyle(disconnect.isPending)}
          >
            Disconnect
          </button>
        </div>
      </Card>
    </PageShell>
  );
}
