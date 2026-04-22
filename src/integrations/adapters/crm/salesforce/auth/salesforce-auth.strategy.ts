import type {
  IntegrationService,
  DecryptedIntegration,
} from '@modules/integrations/integration.service';
import type { RefreshIntegrationUseCase } from '@modules/integrations/use-cases/refresh-integration.use-case';
import type { CrmCredentials } from '@integrations/ports/crm.port';
import type { SalesforceOAuthConfig } from './salesforce-oauth-config';
import {
  IntegrationBrokenError,
  OAuth2RefreshStrategy,
  type FetchLike,
  type ParsedRefreshResponse,
} from '@subsystems/auth';

// Re-export for backward compatibility — callers import IntegrationBrokenError
// from this module today.
export { IntegrationBrokenError };

/**
 * Options for SalesforceAuthStrategy. Extends the base OAuth2 shape with
 * SFDC-specific config + an optional `defaultExpiresInSec` override (SFDC's
 * refresh flow typically omits `expires_in` — 2 hours is the sensible default
 * matching SFDC's session timeout).
 */
export interface SalesforceAuthStrategyOptions {
  integrationService: IntegrationService;
  refreshUseCase: RefreshIntegrationUseCase;
  config: SalesforceOAuthConfig;
  /** Injectable fetch for tests. */
  fetch?: FetchLike;
  /** Injectable clock for tests. Defaults to Date.now. */
  now?: () => number;
  /**
   * Fallback expires_in seconds when SFDC doesn't return one (refresh_token
   * grant typically omits it). Defaults to 2 hours — matches SFDC's default
   * session timeout. Tighten if the org uses a shorter policy.
   */
  defaultExpiresInSec?: number;
}

/**
 * DB-backed auth strategy for Salesforce.
 *
 * Thin SFDC-specific specialization of `OAuth2RefreshStrategy`. Owns:
 *   - SFDC token endpoint URL (built from config.authDomain)
 *   - SFDC-shaped refresh request body (client_id + client_secret, no redirect_uri)
 *   - Response parsing (SFDC sometimes returns a rotated instance_url)
 *   - Credentials shape (accessToken + instanceUrl + apiVersion)
 *
 * The base class handles: expiry check, forceRefresh, POST body, OAuth2
 * error mapping, refresh_token rotation persistence, fetch/clock injection.
 */
export class SalesforceAuthStrategy extends OAuth2RefreshStrategy {
  protected readonly provider = 'salesforce-crm';
  protected readonly defaultExpiresInSec: number;

  private readonly config: SalesforceOAuthConfig;

  constructor(opts: SalesforceAuthStrategyOptions) {
    super({
      integrationService: opts.integrationService,
      refreshUseCase: opts.refreshUseCase,
      fetch: opts.fetch,
      now: opts.now,
    });
    this.config = opts.config;
    this.defaultExpiresInSec = opts.defaultExpiresInSec ?? 7200;
  }

  protected tokenEndpoint(): string {
    return `https://${this.config.authDomain}/services/oauth2/token`;
  }

  protected refreshBodyExtras(): Record<string, string> {
    return {
      client_id: this.config.clientId,
      client_secret: this.config.clientSecret,
    };
  }

  protected parseRefreshResponse(raw: unknown): ParsedRefreshResponse {
    const r = raw as {
      access_token: string;
      refresh_token?: string;
      expires_in?: number;
    };
    return {
      accessToken: r.access_token,
      refreshToken: r.refresh_token,
      expiresInSec: r.expires_in,
    };
  }

  protected buildCredentials(
    accessToken: string,
    integration: DecryptedIntegration,
    refreshRaw?: unknown,
  ): CrmCredentials {
    // SFDC sometimes rotates `instance_url` on refresh — prefer the fresh one
    // if this call just refreshed, otherwise fall back to the stored metadata.
    const raw = refreshRaw as { instance_url?: string } | undefined;
    const metadata = (integration.providerMetadata ?? {}) as { instanceUrl?: string };
    const instanceUrl = raw?.instance_url ?? metadata.instanceUrl;
    if (!instanceUrl) {
      throw new Error(
        `Integration ${integration.id} missing providerMetadata.instanceUrl`,
      );
    }
    return {
      accessToken,
      instanceUrl,
      apiVersion: this.config.apiVersion,
    };
  }
}
