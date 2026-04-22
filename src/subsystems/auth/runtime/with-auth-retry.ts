import { SalesforceSessionExpiredError } from '@integrations/adapters/crm';
import type { CrmCredentials, IAuthStrategy } from '../protocols/auth-strategy';

/**
 * Run `op` with auth-aware retry-once on session expiration.
 *
 * Pattern: resolve creds → run op → if session-expired error → resolve with
 * forceRefresh → retry → propagate. A second session-expired error on the
 * refreshed token propagates rather than looping, so transient adapter bugs
 * can't hang the caller.
 *
 * Hoisted from `src/modules/crm/auth/with-auth-retry.ts` as part of the auth
 * subsystem extraction.
 *
 * TODO(Gate-1 followup): the error-type classification currently depends on
 * `SalesforceSessionExpiredError` from the crm clients package — that's the
 * only "session-expired" error shape in the codebase today. When HubSpot
 * adapter lands it will surface its own 401-style error (HubSpot doesn't have
 * a "session" concept; 401 maps to "token expired / revoked"). Introduce a
 * provider-agnostic `ISessionExpiredError` discriminator in the auth subsystem
 * and have provider error classes implement it. For the Gate-1 slice we keep
 * the SFDC-only classifier — HubSpotAuthStrategy's refresh flow goes through
 * `OAuth2RefreshStrategy.resolve()` directly, not via this retry helper.
 */
export async function withAuthRetry<T>(
  authStrategy: IAuthStrategy,
  integrationId: string,
  op: (credentials: CrmCredentials) => Promise<T>,
): Promise<T> {
  let creds = await authStrategy.resolve(integrationId);
  try {
    return await op(creds);
  } catch (e) {
    if (!(e instanceof SalesforceSessionExpiredError)) throw e;
    creds = await authStrategy.resolve(integrationId, { forceRefresh: true });
    return op(creds);
  }
}
