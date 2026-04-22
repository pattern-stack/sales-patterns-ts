import { describe, expect, it, mock } from 'bun:test';
import type { ConnectIntegrationUseCase } from '@modules/integrations/use-cases/connect-integration.use-case';
import { InMemoryOAuthStateStore } from '@integrations/auth/shared/oauth-state.store';
import {
  OAuthExchangeFailedError,
  OAuthStateInvalidError,
  SalesforceOAuthUseCase,
  type SalesforceOAuthRedirects,
} from '../salesforce-oauth.use-case';
import type { SalesforceOAuthConfig } from '../salesforce-oauth-config';

const CONFIG: SalesforceOAuthConfig = {
  clientId: 'cid',
  clientSecret: 'csecret',
  authDomain: 'login.salesforce.com',
  apiVersion: '60.0',
};

const REDIRECTS: SalesforceOAuthRedirects = {
  redirectUri: 'https://app/oauth/callback',
  successRedirect: 'https://app/integrations',
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

describe('InMemoryOAuthStateStore', () => {
  it('consumes state single-use', async () => {
    const store = new InMemoryOAuthStateStore();
    await store.put('abc', { userId: 'u1', createdAt: new Date() });
    const entry = await store.consume('abc');
    expect(entry?.userId).toBe('u1');
    // Second consume returns null (single-use)
    expect(await store.consume('abc')).toBeNull();
  });

  it('returns null for missing state', async () => {
    const store = new InMemoryOAuthStateStore();
    expect(await store.consume('unknown')).toBeNull();
  });

  it('expires state past TTL', async () => {
    let now = 1000;
    const store = new InMemoryOAuthStateStore({ ttlMs: 500, now: () => now });
    await store.put('abc', { userId: 'u1', createdAt: new Date() });
    now = 2000;
    expect(await store.consume('abc')).toBeNull();
  });
});

describe('SalesforceOAuthUseCase.initiate', () => {
  it('generates hex state and stashes it, returns authorize URL', async () => {
    const store = new InMemoryOAuthStateStore();
    const connect = { execute: mock() } as unknown as ConnectIntegrationUseCase;
    const useCase = new SalesforceOAuthUseCase(CONFIG, REDIRECTS, store, connect);

    const { state, authorizeUrl } = await useCase.initiate('u1');
    expect(state).toMatch(/^[0-9a-f]{64}$/);
    expect(authorizeUrl).toContain('https://login.salesforce.com/services/oauth2/authorize?');
    expect(authorizeUrl).toContain('response_type=code');
    expect(authorizeUrl).toContain('client_id=cid');
    expect(authorizeUrl).toContain(`state=${state}`);
    expect(authorizeUrl).toContain('scope=api+refresh_token+offline_access');

    // State stashed for callback
    const peeked = await store.consume(state);
    expect(peeked?.userId).toBe('u1');
  });
});

describe('SalesforceOAuthUseCase.handleCallback', () => {
  it('exchanges code, fetches userinfo, persists integration', async () => {
    const store = new InMemoryOAuthStateStore();
    await store.put('the-state', { userId: 'u1', createdAt: new Date() });

    const connect = {
      execute: mock(async () => ({ id: 'new-int-id' }) as never),
    } as unknown as ConnectIntegrationUseCase;

    const fetchMock = mock(async (url: string | URL | Request) => {
      const target = typeof url === 'string' ? url : (url as Request).url;
      if (target.includes('/services/oauth2/token')) {
        return jsonResponse({
          access_token: 'at',
          refresh_token: 'rt',
          instance_url: 'https://acme.my.salesforce.com',
          id: 'https://login.salesforce.com/id/00D.../005...',
          issued_at: '1713488400000',
          signature: 'sig',
          scope: 'api refresh_token offline_access',
        });
      }
      if (target.endsWith('/services/oauth2/userinfo')) {
        return jsonResponse({
          sub: 'https://login.salesforce.com/id/...',
          organization_id: '00Dxx000000ABCD',
          preferred_username: 'jane@acme.com',
        });
      }
      throw new Error(`unexpected fetch: ${target}`);
    });

    const useCase = new SalesforceOAuthUseCase(CONFIG, REDIRECTS, store, connect);
    useCase.fetchImpl = fetchMock;

    const result = await useCase.handleCallback('the-code', 'the-state');
    expect(result.successRedirect).toBe('https://app/integrations');
    expect(result.integrationId).toBe('new-int-id');

    const connectArgs = (connect.execute as unknown as { mock: { calls: unknown[][] } }).mock.calls[0]?.[0] as {
      userId: string;
      provider: string;
      externalAccountId: string;
      accessToken: string;
      refreshToken: string;
      providerMetadata: { instanceUrl: string };
    };
    expect(connectArgs.userId).toBe('u1');
    expect(connectArgs.provider).toBe('salesforce-crm');
    expect(connectArgs.externalAccountId).toBe('00Dxx000000ABCD');
    expect(connectArgs.accessToken).toBe('at');
    expect(connectArgs.refreshToken).toBe('rt');
    expect(connectArgs.providerMetadata.instanceUrl).toBe(
      'https://acme.my.salesforce.com',
    );
  });

  it('rejects invalid/expired state', async () => {
    const store = new InMemoryOAuthStateStore();
    const connect = { execute: mock() } as unknown as ConnectIntegrationUseCase;
    const useCase = new SalesforceOAuthUseCase(CONFIG, REDIRECTS, store, connect);
    await expect(useCase.handleCallback('code', 'bad-state')).rejects.toThrow(
      OAuthStateInvalidError,
    );
  });

  it('state is single-use — second callback with same state rejected', async () => {
    const store = new InMemoryOAuthStateStore();
    await store.put('s1', { userId: 'u1', createdAt: new Date() });
    const connect = {
      execute: mock(async () => ({ id: 'x' }) as never),
    } as unknown as ConnectIntegrationUseCase;
    const fetchMock = mock(async (url: string | URL | Request) => {
      const target = typeof url === 'string' ? url : (url as Request).url;
      if (target.includes('/token')) {
        return jsonResponse({
          access_token: 'a',
          refresh_token: 'r',
          instance_url: 'https://x',
          id: '.',
          issued_at: '.',
          signature: '.',
          scope: '.',
        });
      }
      return jsonResponse({ sub: '.', organization_id: 'o' });
    });
    const useCase = new SalesforceOAuthUseCase(CONFIG, REDIRECTS, store, connect);
    useCase.fetchImpl = fetchMock;
    await useCase.handleCallback('c1', 's1');
    await expect(useCase.handleCallback('c2', 's1')).rejects.toThrow(
      OAuthStateInvalidError,
    );
  });

  it('throws OAuthExchangeFailedError when SFDC rejects the code', async () => {
    const store = new InMemoryOAuthStateStore();
    await store.put('state', { userId: 'u1', createdAt: new Date() });
    const connect = { execute: mock() } as unknown as ConnectIntegrationUseCase;
    const fetchMock = mock(async () =>
      jsonResponse({ error: 'invalid_grant', error_description: 'expired code' }, 400),
    );
    const useCase = new SalesforceOAuthUseCase(CONFIG, REDIRECTS, store, connect);
    useCase.fetchImpl = fetchMock;
    let caught: unknown;
    try {
      await useCase.handleCallback('code', 'state');
    } catch (e) {
      caught = e;
    }
    expect(caught).toBeInstanceOf(OAuthExchangeFailedError);
    expect((caught as OAuthExchangeFailedError).status).toBe(400);
    expect((caught as OAuthExchangeFailedError).errorCode).toBe('invalid_grant');
  });
});
