import { Inject, Injectable } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { ConnectIntegrationUseCase } from '@modules/integrations/use-cases/connect-integration.use-case';
import {
  HUBSPOT_OAUTH_CONFIG,
  type HubSpotOAuthConfig,
} from './hubspot-oauth-config';
import { OAUTH_STATE_STORE, type IOAuthStateStore } from '@integrations/auth/shared/oauth-state.store';

type FetchLike = (input: string | URL | Request, init?: RequestInit) => Promise<Response>;

/** UI landing page after a successful connect — reused across providers. */
export const HUBSPOT_OAUTH_SUCCESS_REDIRECT = Symbol.for('HUBSPOT_OAUTH_SUCCESS_REDIRECT');

export interface HubSpotOAuthRedirects {
  successRedirect: string;
}

interface TokenExchangeResponse {
  access_token: string;
  refresh_token: string;
  expires_in: number;
  token_type?: string;
}

interface TokenInfoResponse {
  hub_id: number;
  hub_domain: string;
  user: string;
  user_id: number;
  token: string;
  app_id: number;
  scopes?: string[];
  scope_to_scope_group_pks?: number[];
  expires_in: number;
  scope_groups?: { id: number; portal_id: number; [k: string]: unknown }[];
}

interface ErrorResponse {
  status?: string;
  message?: string;
  error?: string;
  error_description?: string;
}

export class HubSpotOAuthStateInvalidError extends Error {
  constructor(message = 'Invalid or expired OAuth state') {
    super(message);
    this.name = 'HubSpotOAuthStateInvalidError';
  }
}

export class HubSpotOAuthExchangeFailedError extends Error {
  constructor(
    readonly status: number,
    readonly errorCode: string,
    message: string,
  ) {
    super(message);
    this.name = 'HubSpotOAuthExchangeFailedError';
  }
}

/**
 * HubSpot OAuth — authorization-code grant.
 *
 * Mirror of SalesforceOAuthUseCase. Differences:
 *   - Authorize URL: `https://app.hubspot.com/oauth/authorize`
 *   - Token endpoint: `https://api.hubapi.com/oauth/v1/token`
 *   - Token exchange requires `redirect_uri` (SFDC does too, actually — kept
 *     for parity)
 *   - Portal identity comes from GET `/oauth/v1/access-tokens/{access_token}`
 *     after exchange. SFDC uses `/services/oauth2/userinfo`; HubSpot uses
 *     this token-info endpoint which returns `hub_id` + `hub_domain`.
 *
 * Scopes registered on the HubSpot app are passed through from config; they
 * must match exactly what the app has configured or HubSpot rejects with 400.
 */
@Injectable()
export class HubSpotOAuthUseCase {
  constructor(
    @Inject(HUBSPOT_OAUTH_CONFIG)
    private readonly config: HubSpotOAuthConfig,
    @Inject(HUBSPOT_OAUTH_SUCCESS_REDIRECT)
    private readonly redirects: HubSpotOAuthRedirects,
    @Inject(OAUTH_STATE_STORE)
    private readonly stateStore: IOAuthStateStore,
    private readonly connectUseCase: ConnectIntegrationUseCase,
  ) {}

  /** Injected by tests; production uses global fetch. */
  fetchImpl: FetchLike = fetch;

  async initiate(userId: string): Promise<{ state: string; authorizeUrl: string }> {
    const state = randomBytes(32).toString('hex');
    await this.stateStore.put(state, { userId, createdAt: new Date() });
    const params = new URLSearchParams({
      client_id: this.config.clientId,
      redirect_uri: this.config.redirectUri,
      scope: this.config.scopes.join(' '),
      state,
    });
    const authorizeUrl = `https://app.hubspot.com/oauth/authorize?${params.toString()}`;
    return { state, authorizeUrl };
  }

  async handleCallback(
    code: string,
    state: string,
  ): Promise<{ successRedirect: string; integrationId: string }> {
    const entry = await this.stateStore.consume(state);
    if (!entry) {
      throw new HubSpotOAuthStateInvalidError();
    }

    const tokens = await this.exchangeCode(code);
    const tokenInfo = await this.fetchTokenInfo(tokens.access_token);

    const expiresAt = new Date(Date.now() + tokens.expires_in * 1000);

    const connected = await this.connectUseCase.execute({
      userId: entry.userId,
      provider: 'hubspot-crm',
      externalAccountId: String(tokenInfo.hub_id),
      accessToken: tokens.access_token,
      refreshToken: tokens.refresh_token,
      expiresAt,
      providerMetadata: {
        hubId: tokenInfo.hub_id,
        hubDomain: tokenInfo.hub_domain,
        tokenType: tokens.token_type ?? 'bearer',
        scopes: tokenInfo.scopes ?? this.config.scopes,
        appId: tokenInfo.app_id,
        userEmail: tokenInfo.user,
        userId: tokenInfo.user_id,
      },
    });

    return {
      successRedirect: this.redirects.successRedirect,
      integrationId: connected.id,
    };
  }

  private async exchangeCode(code: string): Promise<TokenExchangeResponse> {
    const endpoint = 'https://api.hubapi.com/oauth/v1/token';
    const body = new URLSearchParams({
      grant_type: 'authorization_code',
      client_id: this.config.clientId,
      client_secret: this.config.clientSecret,
      redirect_uri: this.config.redirectUri,
      code,
    });
    const res = await this.fetchImpl(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    });
    if (!res.ok) {
      const err = (await safeJson(res)) as Partial<ErrorResponse>;
      throw new HubSpotOAuthExchangeFailedError(
        res.status,
        err.error ?? err.status ?? 'unknown',
        err.error_description ?? err.message ?? `Token exchange failed with ${res.status}`,
      );
    }
    return (await res.json()) as TokenExchangeResponse;
  }

  private async fetchTokenInfo(accessToken: string): Promise<TokenInfoResponse> {
    // HubSpot's token-info endpoint returns portal + user metadata for the
    // access token. Used here to discover hub_id + hub_domain so we can
    // persist them on providerMetadata for the auth strategy to read back.
    const res = await this.fetchImpl(
      `https://api.hubapi.com/oauth/v1/access-tokens/${encodeURIComponent(accessToken)}`,
    );
    if (!res.ok) {
      throw new HubSpotOAuthExchangeFailedError(
        res.status,
        'token_info_failed',
        `Token-info lookup failed with ${res.status}`,
      );
    }
    return (await res.json()) as TokenInfoResponse;
  }
}

async function safeJson(res: Response): Promise<unknown> {
  try {
    return await res.clone().json();
  } catch {
    return {};
  }
}
