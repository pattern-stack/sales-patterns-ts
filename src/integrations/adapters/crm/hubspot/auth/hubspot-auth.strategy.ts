import type {
  IntegrationService,
  DecryptedIntegration,
} from '@modules/integrations/integration.service';
import type { RefreshIntegrationUseCase } from '@modules/integrations/use-cases/refresh-integration.use-case';
import type { CrmCredentials } from '@integrations/ports/crm.port';
import type { HubSpotOAuthConfig } from './hubspot-oauth-config';
import {
  OAuth2RefreshStrategy,
  type FetchLike,
  type ParsedRefreshResponse,
} from '@subsystems/auth';

export interface HubSpotAuthStrategyOptions {
  integrationService: IntegrationService;
  refreshUseCase: RefreshIntegrationUseCase;
  config: HubSpotOAuthConfig;
  /** Injectable fetch for tests. */
  fetch?: FetchLike;
  /** Injectable clock for tests. Defaults to Date.now. */
  now?: () => number;
}

/**
 * DB-backed auth strategy for HubSpot.
 *
 * Second `IAuthStrategy` consumer — validates that `OAuth2RefreshStrategy`
 * is actually generic (Gate-1 evidence for codegen-patterns issue #59).
 *
 * SFDC-vs-HubSpot deltas this subclass handles:
 *   - Token endpoint is fixed (`api.hubapi.com/oauth/v1/token`) — no authDomain
 *   - HubSpot requires `redirect_uri` in the refresh body (SFDC doesn't)
 *   - HubSpot always rotates the `refresh_token` on refresh (SFDC sometimes)
 *   - Access tokens expire in 30 min (vs SFDC's 2-hour default)
 *   - Response contains only `{access_token, refresh_token, expires_in}` —
 *     no instance-specific URL (HubSpot uses api.hubapi.com globally, with
 *     portal id carried separately in `providerMetadata.hubId`)
 *
 * All of these are provider-specific overrides — the base class `resolve()`
 * stays unchanged.
 */
export class HubSpotAuthStrategy extends OAuth2RefreshStrategy {
  protected readonly provider = 'hubspot-crm';
  // HubSpot documents a fixed 30-min access token lifetime and always returns
  // `expires_in` in the response — default is used only if we hit a surprise
  // response shape.
  protected readonly defaultExpiresInSec = 1800;

  private readonly config: HubSpotOAuthConfig;

  constructor(opts: HubSpotAuthStrategyOptions) {
    super({
      integrationService: opts.integrationService,
      refreshUseCase: opts.refreshUseCase,
      fetch: opts.fetch,
      now: opts.now,
    });
    this.config = opts.config;
  }

  protected tokenEndpoint(): string {
    return 'https://api.hubapi.com/oauth/v1/token';
  }

  protected refreshBodyExtras(): Record<string, string> {
    return {
      client_id: this.config.clientId,
      client_secret: this.config.clientSecret,
      // HubSpot requires redirect_uri on refresh. This is the load-bearing
      // SFDC-vs-HubSpot difference that forced `refreshBodyExtras()` to be
      // a hook rather than hardcoded in the base class.
      redirect_uri: this.config.redirectUri,
    };
  }

  protected parseRefreshResponse(raw: unknown): ParsedRefreshResponse {
    const r = raw as {
      access_token: string;
      refresh_token: string; // always present for HubSpot (rotation)
      expires_in: number; // always present (1800s)
    };
    return {
      accessToken: r.access_token,
      refreshToken: r.refresh_token,
      expiresInSec: r.expires_in,
    };
  }

  protected buildCredentials(
    accessToken: string,
    _integration: DecryptedIntegration,
  ): CrmCredentials {
    // HubSpot doesn't carry an instance URL — the REST API is reachable at
    // `api.hubapi.com` globally. The adapter constructs the base URL itself.
    // Portal identity travels via `providerMetadata.hubId`, but it's not
    // needed at the credentials boundary; the access token alone identifies
    // the portal because it's minted against a specific `hub_id`.
    return {
      accessToken,
    };
  }
}
