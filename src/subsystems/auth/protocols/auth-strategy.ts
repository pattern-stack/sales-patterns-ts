/**
 * IAuthStrategy — the auth-subsystem port.
 *
 * Hoisted from `src/modules/crm/ports/crm.port.ts` (Phase 2a of the auth
 * subsystem extraction; Gate-1 evidence for codegen-patterns issue #59).
 * The CRM port file re-exports these symbols so existing imports keep
 * working while the auth subsystem settles into its new home.
 *
 * Upstream target: `@pattern-stack/codegen` `runtime/subsystems/auth/`.
 * See `docs/gate-1-auth-extraction-findings.md` for the extraction rationale.
 */

/**
 * Credentials the adapter consumes — opaque bag at this boundary. Provider-
 * specific shapes (instanceUrl for SFDC, no host for HubSpot) live inside.
 */
export interface CrmCredentials {
  accessToken: string;
  instanceUrl?: string;
  refreshToken?: string;
  [extra: string]: unknown;
}

export interface AuthResolveOptions {
  /**
   * Force the strategy to bypass its cache and mint fresh credentials. The
   * adapter uses this after catching a session-expired error; a second
   * resolve that still returns an expired token fails hard rather than looping.
   */
  forceRefresh?: boolean;
}

/**
 * Auth-strategy contract shared by every integration adapter.
 *
 * Implementations currently: `SalesforceAuthStrategy`, `HubSpotAuthStrategy`,
 * `StubAuthStrategy`. All three extend the base class
 * `OAuth2RefreshStrategy` (via `runtime/oauth2-refresh.strategy.ts`) for the
 * refresh flow; adapters depend only on this interface.
 */
export interface IAuthStrategy {
  resolve(
    integrationId: string,
    opts?: AuthResolveOptions,
  ): Promise<CrmCredentials>;
}
