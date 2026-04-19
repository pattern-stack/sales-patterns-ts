import type { IntegrationService } from '@modules/integrations/integration.service';
import type { RefreshIntegrationUseCase } from '@modules/integrations/use-cases/refresh-integration.use-case';
type FetchLike = (input: string | URL | Request, init?: RequestInit) => Promise<Response>;
import type {
  AuthResolveOptions,
  CrmCredentials,
  IAuthStrategy,
} from '../ports/crm.port';
import type { SalesforceOAuthConfig } from './salesforce-oauth-config';

/** Safety window before expiry that triggers a refresh. */
const REFRESH_SAFETY_MS = 5 * 60 * 1000;

/**
 * Thrown when SFDC returns 400 invalid_grant on refresh — the refresh token
 * itself is dead (user revoked, org deactivated, etc.). The integration is
 * marked broken so it stops being picked up; caller presents a reconnect
 * prompt via the OAuth flow (D5).
 */
export class IntegrationBrokenError extends Error {
  constructor(
    readonly integrationId: string,
    readonly errorCode: string,
    readonly errorDescription: string,
  ) {
    super(
      `Integration ${integrationId} broken: ${errorCode} - ${errorDescription}`,
    );
    this.name = 'IntegrationBrokenError';
  }
}

interface TokenResponse {
  access_token: string;
  refresh_token?: string;
  instance_url: string;
  issued_at: string;
  /** Some SFDC flows return expires_in (seconds); refresh_token flow often doesn't. */
  expires_in?: number;
}

interface ErrorResponse {
  error: string;
  error_description: string;
}

export interface SalesforceAuthStrategyOptions {
  integrationService: IntegrationService;
  refreshUseCase: RefreshIntegrationUseCase;
  config: SalesforceOAuthConfig;
  /** Injectable fetch for tests. */
  fetch?: FetchLike;
  /** Injectable clock for tests. Defaults to Date.now. */
  now?: () => number;
  /**
   * Fallback expires_in seconds to persist when SFDC doesn't return one
   * (refresh_token grant typically omits it). Defaults to 2 hours — matches
   * SFDC's default session timeout. Tighten if the org uses a shorter policy.
   */
  defaultExpiresInSec?: number;
}

/**
 * DB-backed auth strategy for Salesforce (Stack D replacement for StubAuthStrategy).
 *
 * resolve(integrationId, opts) workflow:
 *   1. Fetch integration with decrypted tokens.
 *   2. If `opts.forceRefresh` OR `expires_at < now + 5min`: hit the SFDC
 *      token endpoint with grant_type=refresh_token, persist new tokens
 *      via RefreshIntegrationUseCase (which handles encryption).
 *   3. Return CrmCredentials { accessToken, instanceUrl, apiVersion }.
 *
 * Broken-token detection: a 400 with `invalid_grant` means the refresh
 * token is dead. We throw IntegrationBrokenError so the caller can mark
 * the integration and prompt the user to reconnect.
 */
export class SalesforceAuthStrategy implements IAuthStrategy {
  private readonly integrationService: IntegrationService;
  private readonly refreshUseCase: RefreshIntegrationUseCase;
  private readonly config: SalesforceOAuthConfig;
  private readonly fetchImpl: FetchLike;
  private readonly now: () => number;
  private readonly defaultExpiresInSec: number;

  constructor(opts: SalesforceAuthStrategyOptions) {
    this.integrationService = opts.integrationService;
    this.refreshUseCase = opts.refreshUseCase;
    this.config = opts.config;
    this.fetchImpl = opts.fetch ?? fetch;
    this.now = opts.now ?? Date.now;
    this.defaultExpiresInSec = opts.defaultExpiresInSec ?? 7200;
  }

  async resolve(
    integrationId: string,
    opts: AuthResolveOptions = {},
  ): Promise<CrmCredentials> {
    const integration = await this.integrationService.findByIdDecrypted(integrationId);
    if (!integration) {
      throw new Error(`Integration ${integrationId} not found`);
    }
    if (integration.provider !== 'salesforce-crm') {
      throw new Error(
        `SalesforceAuthStrategy called for non-SFDC integration ${integrationId} (provider=${integration.provider})`,
      );
    }

    const instanceUrl = this.readInstanceUrl(integration.providerMetadata);
    if (!instanceUrl) {
      throw new Error(
        `Integration ${integrationId} missing providerMetadata.instanceUrl`,
      );
    }

    const needsRefresh =
      opts.forceRefresh ||
      this.isExpiring(integration.expiresAt) ||
      !integration.accessToken;

    if (!needsRefresh) {
      return {
        accessToken: integration.accessToken,
        instanceUrl,
        apiVersion: this.config.apiVersion,
      };
    }

    if (!integration.refreshToken) {
      throw new IntegrationBrokenError(
        integrationId,
        'no_refresh_token',
        'Integration has no refresh token; user must reconnect',
      );
    }

    const refreshed = await this.exchangeRefreshToken(
      integrationId,
      integration.refreshToken,
    );
    const newExpiresAt = new Date(
      this.now() + (refreshed.expires_in ?? this.defaultExpiresInSec) * 1000,
    );
    await this.refreshUseCase.execute({
      integrationId,
      accessToken: refreshed.access_token,
      refreshToken: refreshed.refresh_token ?? undefined,
      expiresAt: newExpiresAt,
    });

    return {
      accessToken: refreshed.access_token,
      instanceUrl: refreshed.instance_url ?? instanceUrl,
      apiVersion: this.config.apiVersion,
    };
  }

  private isExpiring(expiresAt: Date | null): boolean {
    if (!expiresAt) return true;
    return expiresAt.getTime() - this.now() < REFRESH_SAFETY_MS;
  }

  private readInstanceUrl(metadata: unknown): string | null {
    if (!metadata || typeof metadata !== 'object') return null;
    const url = (metadata as Record<string, unknown>).instanceUrl;
    return typeof url === 'string' ? url : null;
  }

  private async exchangeRefreshToken(
    integrationId: string,
    refreshToken: string,
  ): Promise<TokenResponse> {
    const endpoint = `https://${this.config.authDomain}/services/oauth2/token`;
    const body = new URLSearchParams({
      grant_type: 'refresh_token',
      client_id: this.config.clientId,
      client_secret: this.config.clientSecret,
      refresh_token: refreshToken,
    });
    const response = await this.fetchImpl(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    });
    if (!response.ok) {
      const err = (await this.safeJson(response)) as Partial<ErrorResponse>;
      if (response.status === 400 && err.error === 'invalid_grant') {
        throw new IntegrationBrokenError(
          integrationId,
          err.error ?? 'invalid_grant',
          err.error_description ?? 'refresh token rejected',
        );
      }
      throw new Error(
        `Salesforce token refresh failed: ${response.status} ${err.error ?? ''} ${err.error_description ?? ''}`.trim(),
      );
    }
    return (await response.json()) as TokenResponse;
  }

  private async safeJson(response: Response): Promise<unknown> {
    try {
      return await response.clone().json();
    } catch {
      return {};
    }
  }
}
