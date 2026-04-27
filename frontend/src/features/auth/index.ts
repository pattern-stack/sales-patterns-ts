/**
 * Auth feature — barrel.
 *
 * Public API surface for the OAuth integration lifecycle UI.
 * Pages, organisms and the app shell import from here so the internal
 * file layout can move without touching consumers.
 */

export type {
  IntegrationStatus,
  IntegrationSummary,
  IntegrationDetail,
  IntegrationDetailScope,
  ReauthEvent,
  ProviderRegistryEntry,
  ProviderRegistryScope,
} from "./types";

export { PROVIDER_REGISTRY } from "./provider-registry";

export { ReauthShell } from "./reauth-shell";
export type { ReauthShellProps } from "./reauth-shell";

export {
  useIntegrations,
  useIntegration,
  useConnectFlow,
  useReconnect,
  useDisconnect,
  useReauthEvents,
} from "./hooks";

export type {
  UseIntegrationsResult,
  UseIntegrationResult,
  UseConnectFlowResult,
  UseReconnectResult,
  UseDisconnectResult,
  UseReauthEventsOptions,
} from "./hooks";

export { IntegrationsIndexPage } from "./pages/IntegrationsIndexPage";
export { IntegrationDetailPage } from "./pages/IntegrationDetailPage";
export { OAuthCallbackPage } from "./pages/OAuthCallbackPage";
export { ReauthShell } from "./reauth-shell";
export type { ReauthShellProps } from "./reauth-shell";
