import { SalesforceSessionExpiredError } from '../clients';
import type { CrmCredentials, IAuthStrategy } from '../ports/crm.port';

/**
 * Run `op` with auth-aware retry-once on session expiration.
 *
 * Pattern (spec Layer 3 + B3/B4 decision): resolve creds → run op →
 * if SalesforceSessionExpiredError → resolve with forceRefresh → retry → propagate.
 * A second session-expired error on the refreshed token propagates to the caller
 * rather than looping, so transient adapter bugs can't hang the sync.
 *
 * Lives at the use-case layer because the adapter doesn't know integrationId
 * (ICrmPort.sync takes resolved credentials by design — keeps the hexagonal
 * boundary clean).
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
