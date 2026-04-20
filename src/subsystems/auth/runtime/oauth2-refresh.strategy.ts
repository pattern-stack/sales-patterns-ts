import type {
  IntegrationService,
  DecryptedIntegration,
} from '@modules/integrations/integration.service';
import type { RefreshIntegrationUseCase } from '@modules/integrations/use-cases/refresh-integration.use-case';
import type {
  AuthResolveOptions,
  CrmCredentials,
  IAuthStrategy,
} from '../protocols/auth-strategy';
import { IntegrationBrokenError } from './integration-broken.error';

type FetchLike = (input: string | URL | Request, init?: RequestInit) => Promise<Response>;

/** Safety window before expiry that triggers a refresh. */
const REFRESH_SAFETY_MS = 5 * 60 * 1000;

/**
 * Shared options every OAuth2-refresh-capable auth strategy accepts.
 * Subclasses extend this with provider-specific config.
 */
export interface OAuth2RefreshStrategyOptions {
  integrationService: IntegrationService;
  refreshUseCase: RefreshIntegrationUseCase;
  /** Injectable fetch for tests. */
  fetch?: FetchLike;
  /** Injectable clock for tests. Defaults to Date.now. */
  now?: () => number;
}

export interface ParsedRefreshResponse {
  accessToken: string;
  /** New refresh token if the provider rotated it (HubSpot: always, SFDC: sometimes). */
  refreshToken?: string;
  /** Seconds from now. If omitted, subclass `defaultExpiresInSec` applies. */
  expiresInSec?: number;
}

/**
 * Abstract base class for OAuth2 refresh-token strategies.
 *
 * Extracted from the original single-consumer `SalesforceAuthStrategy` to
 * support multiple providers cleanly. Template-method pattern: `resolve()`
 * is concrete; four small hooks inject provider specifics.
 *
 * Subclass contract:
 *   - `provider`                — slug matched against `integrations.provider`
 *   - `defaultExpiresInSec`     — fallback when refresh response omits `expires_in`
 *   - `tokenEndpoint()`         — URL to POST the refresh grant
 *   - `refreshBodyExtras()`     — provider-specific body params
 *   - `parseRefreshResponse()`  — raw JSON → ParsedRefreshResponse
 *   - `buildCredentials()`      — `accessToken` + stored integration + optional
 *                                 raw refresh response → `CrmCredentials`
 *
 * Base handles: expiry check w/ 5-min safety window, `forceRefresh` escape
 * hatch, POST form-urlencoded body, OAuth2 error mapping to
 * `IntegrationBrokenError`, refresh-token rotation persistence, fetch + clock
 * injection for tests.
 */
export abstract class OAuth2RefreshStrategy implements IAuthStrategy {
  protected abstract readonly provider: string;
  protected abstract readonly defaultExpiresInSec: number;

  protected readonly integrationService: IntegrationService;
  protected readonly refreshUseCase: RefreshIntegrationUseCase;
  protected readonly fetchImpl: FetchLike;
  protected readonly now: () => number;

  constructor(opts: OAuth2RefreshStrategyOptions) {
    this.integrationService = opts.integrationService;
    this.refreshUseCase = opts.refreshUseCase;
    this.fetchImpl = opts.fetch ?? fetch;
    this.now = opts.now ?? Date.now;
  }

  async resolve(
    integrationId: string,
    opts: AuthResolveOptions = {},
  ): Promise<CrmCredentials> {
    const integration = await this.integrationService.findByIdDecrypted(integrationId);
    if (!integration) {
      throw new Error(`Integration ${integrationId} not found`);
    }
    if (integration.provider !== this.provider) {
      throw new Error(
        `${this.constructor.name} called for non-${this.provider} integration ${integrationId} (provider=${integration.provider})`,
      );
    }

    const needsRefresh =
      opts.forceRefresh ||
      this.isExpiring(integration.expiresAt) ||
      !integration.accessToken;

    if (!needsRefresh) {
      return this.buildCredentials(integration.accessToken, integration);
    }

    if (!integration.refreshToken) {
      throw new IntegrationBrokenError(
        integrationId,
        'no_refresh_token',
        'Integration has no refresh token; user must reconnect',
      );
    }

    const { parsed, raw } = await this.executeRefresh(integrationId, integration.refreshToken);
    const newExpiresAt = new Date(
      this.now() + (parsed.expiresInSec ?? this.defaultExpiresInSec) * 1000,
    );
    await this.refreshUseCase.execute({
      integrationId,
      accessToken: parsed.accessToken,
      refreshToken: parsed.refreshToken ?? undefined,
      expiresAt: newExpiresAt,
    });

    return this.buildCredentials(parsed.accessToken, integration, raw);
  }

  protected abstract tokenEndpoint(): string;
  protected abstract refreshBodyExtras(): Record<string, string>;
  protected abstract parseRefreshResponse(raw: unknown): ParsedRefreshResponse;
  protected abstract buildCredentials(
    accessToken: string,
    integration: DecryptedIntegration,
    refreshRaw?: unknown,
  ): CrmCredentials;

  private async executeRefresh(
    integrationId: string,
    refreshToken: string,
  ): Promise<{ parsed: ParsedRefreshResponse; raw: unknown }> {
    const body = new URLSearchParams({
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
      ...this.refreshBodyExtras(),
    });
    const response = await this.fetchImpl(this.tokenEndpoint(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    });
    if (!response.ok) {
      const err = (await safeJson(response)) as Partial<{
        error: string;
        error_description: string;
        message: string;
      }>;
      if (
        response.status === 400 &&
        (err.error === 'invalid_grant' || err.error === 'invalid_token')
      ) {
        throw new IntegrationBrokenError(
          integrationId,
          err.error ?? 'invalid_grant',
          err.error_description ?? err.message ?? 'refresh token rejected',
        );
      }
      throw new Error(
        `${this.provider} token refresh failed: ${response.status} ${err.error ?? ''} ${err.error_description ?? err.message ?? ''}`.trim(),
      );
    }
    const raw = await response.json();
    return { parsed: this.parseRefreshResponse(raw), raw };
  }

  private isExpiring(expiresAt: Date | null): boolean {
    if (!expiresAt) return true;
    return expiresAt.getTime() - this.now() < REFRESH_SAFETY_MS;
  }
}

async function safeJson(response: Response): Promise<unknown> {
  try {
    return await response.clone().json();
  } catch {
    return {};
  }
}

export type { FetchLike };
