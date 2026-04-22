import { Inject, Injectable } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { ConnectIntegrationUseCase } from '@modules/integrations/use-cases/connect-integration.use-case';
import {
  SALESFORCE_OAUTH_CONFIG,
  type SalesforceOAuthConfig,
} from './salesforce-oauth-config';
import { OAUTH_STATE_STORE, type IOAuthStateStore } from '@integrations/auth/shared/oauth-state.store';

type FetchLike = (input: string | URL | Request, init?: RequestInit) => Promise<Response>;

/**
 * Redirect URI configured on the SFDC connected app. Pulled from env at
 * module boot; kept separate from SalesforceOAuthConfig because redirect
 * URIs are deployment-specific (vary across envs) while client id/secret
 * are tenant-specific.
 */
export const SALESFORCE_OAUTH_REDIRECT = Symbol.for('SALESFORCE_OAUTH_REDIRECT');
/** UI landing page after a successful connect. Pulled from env. */
export const CRM_OAUTH_SUCCESS_REDIRECT = Symbol.for('CRM_OAUTH_SUCCESS_REDIRECT');

export interface SalesforceOAuthRedirects {
  redirectUri: string;
  successRedirect: string;
}

interface TokenExchangeResponse {
  access_token: string;
  refresh_token?: string;
  instance_url: string;
  id: string;
  issued_at: string;
  signature: string;
  scope: string;
}

interface UserInfoResponse {
  sub: string;
  organization_id: string;
  preferred_username?: string;
  email?: string;
}

interface ErrorResponse {
  error: string;
  error_description?: string;
}

export class OAuthStateInvalidError extends Error {
  constructor(message = 'Invalid or expired OAuth state') {
    super(message);
    this.name = 'OAuthStateInvalidError';
  }
}

export class OAuthExchangeFailedError extends Error {
  constructor(
    readonly status: number,
    readonly errorCode: string,
    message: string,
  ) {
    super(message);
    this.name = 'OAuthExchangeFailedError';
  }
}

/**
 * Salesforce OAuth workflow — authorization-code grant.
 *
 * Flow:
 *   1. `initiate(userId)` generates a 32-byte hex state, stashes
 *      { userId, createdAt } in the state store (10-min TTL), returns the
 *      SFDC /services/oauth2/authorize URL with redirect_uri + scopes.
 *   2. User consents in SFDC, SFDC redirects to our callback with code + state.
 *   3. `handleCallback(code, state)` consumes state (single-use + expiry),
 *      POSTs grant_type=authorization_code to /services/oauth2/token, reads
 *      the org id via /services/oauth2/userinfo, persists via
 *      ConnectIntegrationUseCase (which encrypts), returns the success redirect.
 *
 * Scopes requested: `api refresh_token offline_access`. offline_access is what
 * makes SFDC mint a refresh token so the auth strategy can renew later.
 */
@Injectable()
export class SalesforceOAuthUseCase {
  constructor(
    @Inject(SALESFORCE_OAUTH_CONFIG)
    private readonly config: SalesforceOAuthConfig,
    @Inject(SALESFORCE_OAUTH_REDIRECT)
    private readonly redirects: SalesforceOAuthRedirects,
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
      response_type: 'code',
      client_id: this.config.clientId,
      redirect_uri: this.redirects.redirectUri,
      state,
      scope: 'api refresh_token offline_access',
    });
    const authorizeUrl = `https://${this.config.authDomain}/services/oauth2/authorize?${params.toString()}`;
    return { state, authorizeUrl };
  }

  async handleCallback(
    code: string,
    state: string,
  ): Promise<{ successRedirect: string; integrationId: string }> {
    const entry = await this.stateStore.consume(state);
    if (!entry) {
      throw new OAuthStateInvalidError();
    }

    const tokens = await this.exchangeCode(code);
    const userInfo = await this.fetchUserInfo(tokens.access_token, tokens.instance_url);

    const connected = await this.connectUseCase.execute({
      userId: entry.userId,
      provider: 'salesforce-crm',
      externalAccountId: userInfo.organization_id,
      accessToken: tokens.access_token,
      refreshToken: tokens.refresh_token ?? null,
      expiresAt: null,
      providerMetadata: {
        instanceUrl: tokens.instance_url,
        id: tokens.id,
        issuedAt: tokens.issued_at,
        scope: tokens.scope,
      },
    });

    return {
      successRedirect: this.redirects.successRedirect,
      integrationId: connected.id,
    };
  }

  private async exchangeCode(code: string): Promise<TokenExchangeResponse> {
    const endpoint = `https://${this.config.authDomain}/services/oauth2/token`;
    const body = new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      client_id: this.config.clientId,
      client_secret: this.config.clientSecret,
      redirect_uri: this.redirects.redirectUri,
    });
    const res = await this.fetchImpl(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    });
    if (!res.ok) {
      const err = (await safeJson(res)) as Partial<ErrorResponse>;
      throw new OAuthExchangeFailedError(
        res.status,
        err.error ?? 'unknown',
        err.error_description ?? `Token exchange failed with ${res.status}`,
      );
    }
    return (await res.json()) as TokenExchangeResponse;
  }

  private async fetchUserInfo(
    accessToken: string,
    instanceUrl: string,
  ): Promise<UserInfoResponse> {
    const res = await this.fetchImpl(`${instanceUrl}/services/oauth2/userinfo`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!res.ok) {
      throw new OAuthExchangeFailedError(
        res.status,
        'userinfo_failed',
        `userinfo fetch failed with ${res.status}`,
      );
    }
    return (await res.json()) as UserInfoResponse;
  }
}

async function safeJson(res: Response): Promise<unknown> {
  try {
    return await res.clone().json();
  } catch {
    return {};
  }
}

