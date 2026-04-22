import { describe, expect, it, mock } from 'bun:test';
import type { ConnectIntegrationUseCase } from '@modules/integrations/use-cases/connect-integration.use-case';
import { InMemoryOAuthStateStore } from '@integrations/auth';
import {
  HubSpotOAuthExchangeFailedError,
  HubSpotOAuthStateInvalidError,
  HubSpotOAuthUseCase,
  type HubSpotOAuthRedirects,
} from '../hubspot-oauth.use-case';
import type { HubSpotOAuthConfig } from '../hubspot-oauth-config';

const CONFIG: HubSpotOAuthConfig = {
  clientId: 'hs-cid',
  clientSecret: 'hs-csecret',
  redirectUri: 'http://localhost:9000/crm/oauth/hubspot/callback',
  scopes: ['oauth', 'crm.objects.deals.read', 'crm.objects.companies.read'],
};

const REDIRECTS: HubSpotOAuthRedirects = {
  successRedirect: 'http://localhost:4000/integrations',
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

describe('HubSpotOAuthUseCase.initiate', () => {
  it('generates hex state and returns a HubSpot authorize URL with the configured scopes', async () => {
    const store = new InMemoryOAuthStateStore();
    const connect = { execute: mock() } as unknown as ConnectIntegrationUseCase;
    const useCase = new HubSpotOAuthUseCase(CONFIG, REDIRECTS, store, connect);

    const { state, authorizeUrl } = await useCase.initiate('u1');
    expect(state).toMatch(/^[0-9a-f]{64}$/); // 32 bytes hex
    expect(authorizeUrl.startsWith('https://app.hubspot.com/oauth/authorize?')).toBe(true);
    const url = new URL(authorizeUrl);
    expect(url.searchParams.get('client_id')).toBe('hs-cid');
    expect(url.searchParams.get('redirect_uri')).toBe(CONFIG.redirectUri);
    expect(url.searchParams.get('scope')).toBe(CONFIG.scopes.join(' '));
    expect(url.searchParams.get('state')).toBe(state);

    // state was stashed — consuming it returns the userId
    const entry = await store.consume(state);
    expect(entry?.userId).toBe('u1');
  });
});

describe('HubSpotOAuthUseCase.handleCallback', () => {
  it('exchanges code, fetches token-info, persists integration, returns success redirect', async () => {
    const store = new InMemoryOAuthStateStore();
    await store.put('state-abc', { userId: 'u1', createdAt: new Date() });

    const connect = {
      execute: mock(async () => ({ id: 'int-hs-9' }) as never),
    } as unknown as ConnectIntegrationUseCase;

    const useCase = new HubSpotOAuthUseCase(CONFIG, REDIRECTS, store, connect);
    useCase.fetchImpl = mock(async (url: string | URL | Request) => {
      const u = url.toString();
      if (u === 'https://api.hubapi.com/oauth/v1/token') {
        return jsonResponse({
          access_token: 'hs-access',
          refresh_token: 'hs-refresh',
          expires_in: 1800,
          token_type: 'bearer',
        });
      }
      if (u.startsWith('https://api.hubapi.com/oauth/v1/access-tokens/')) {
        return jsonResponse({
          hub_id: 343182496,
          hub_domain: 'dealbrain-sandbox.hubspot.com',
          user: 'dev@example.com',
          user_id: 42,
          token: 'hs-access',
          app_id: 37177549,
          scopes: CONFIG.scopes,
          expires_in: 1800,
        });
      }
      throw new Error(`unexpected URL: ${u}`);
    }) as typeof useCase.fetchImpl;

    const result = await useCase.handleCallback('code-xyz', 'state-abc');
    expect(result.successRedirect).toBe(REDIRECTS.successRedirect);
    expect(result.integrationId).toBe('int-hs-9');

    expect(connect.execute).toHaveBeenCalledTimes(1);
    const [input] = (connect.execute as ReturnType<typeof mock>).mock.calls[0];
    expect(input.provider).toBe('hubspot-crm');
    expect(input.externalAccountId).toBe('343182496');
    expect(input.accessToken).toBe('hs-access');
    expect(input.refreshToken).toBe('hs-refresh');
    expect(input.expiresAt).toBeInstanceOf(Date);
    expect(input.providerMetadata).toEqual({
      hubId: 343182496,
      hubDomain: 'dealbrain-sandbox.hubspot.com',
      tokenType: 'bearer',
      scopes: CONFIG.scopes,
      appId: 37177549,
      userEmail: 'dev@example.com',
      userId: 42,
    });
  });

  it('throws HubSpotOAuthStateInvalidError for unknown state', async () => {
    const store = new InMemoryOAuthStateStore();
    const connect = { execute: mock() } as unknown as ConnectIntegrationUseCase;
    const useCase = new HubSpotOAuthUseCase(CONFIG, REDIRECTS, store, connect);
    await expect(useCase.handleCallback('c', 'bogus')).rejects.toThrow(
      HubSpotOAuthStateInvalidError,
    );
  });

  it('consumes state single-use', async () => {
    const store = new InMemoryOAuthStateStore();
    await store.put('state-once', { userId: 'u1', createdAt: new Date() });
    const connect = {
      execute: mock(async () => ({ id: 'int-1' }) as never),
    } as unknown as ConnectIntegrationUseCase;
    const useCase = new HubSpotOAuthUseCase(CONFIG, REDIRECTS, store, connect);
    useCase.fetchImpl = mock(async () =>
      jsonResponse({
        access_token: 'a',
        refresh_token: 'r',
        expires_in: 1800,
      }),
    ) as typeof useCase.fetchImpl;

    // First call consumes the state
    useCase.fetchImpl = (mock(async (url: string | URL | Request) => {
      if (url.toString().includes('/oauth/v1/token')) {
        return jsonResponse({ access_token: 'a', refresh_token: 'r', expires_in: 1800 });
      }
      return jsonResponse({
        hub_id: 1,
        hub_domain: 'd',
        user: 'u',
        user_id: 1,
        token: 'a',
        app_id: 1,
        expires_in: 1800,
      });
    }) as unknown) as typeof useCase.fetchImpl;
    await useCase.handleCallback('code1', 'state-once');

    // Second call → state is gone → state-invalid
    await expect(useCase.handleCallback('code2', 'state-once')).rejects.toThrow(
      HubSpotOAuthStateInvalidError,
    );
  });

  it('throws HubSpotOAuthExchangeFailedError on non-2xx token exchange', async () => {
    const store = new InMemoryOAuthStateStore();
    await store.put('state-fail', { userId: 'u1', createdAt: new Date() });
    const connect = { execute: mock() } as unknown as ConnectIntegrationUseCase;
    const useCase = new HubSpotOAuthUseCase(CONFIG, REDIRECTS, store, connect);
    useCase.fetchImpl = mock(async () =>
      jsonResponse({ status: 'BAD_AUTH_CODE', message: 'missing or invalid code' }, 400),
    ) as typeof useCase.fetchImpl;
    await expect(useCase.handleCallback('bad', 'state-fail')).rejects.toThrow(
      HubSpotOAuthExchangeFailedError,
    );
  });
});
