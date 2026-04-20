import { describe, expect, it, mock } from 'bun:test';
import type { IntegrationService, DecryptedIntegration } from '@modules/integrations/integration.service';
import type { RefreshIntegrationUseCase } from '@modules/integrations/use-cases/refresh-integration.use-case';
import type { SalesforceOAuthConfig } from '../salesforce-oauth-config';
import {
  IntegrationBrokenError,
  SalesforceAuthStrategy,
} from '../salesforce-auth.strategy';

const CONFIG: SalesforceOAuthConfig = {
  clientId: 'test-client-id',
  clientSecret: 'test-client-secret',
  authDomain: 'login.salesforce.com',
  apiVersion: '60.0',
};

function makeIntegration(overrides: Partial<DecryptedIntegration> = {}): DecryptedIntegration {
  return {
    id: 'int-1',
    userId: 'u1',
    provider: 'salesforce-crm',
    externalAccountId: '00Dxx',
    accessToken: 'valid-access-token',
    refreshToken: 'valid-refresh-token',
    expiresAt: new Date('2026-04-19T01:00:00Z'),
    providerMetadata: { instanceUrl: 'https://acme.my.salesforce.com' },
    createdAt: new Date('2026-04-19T00:00:00Z'),
    updatedAt: new Date('2026-04-19T00:00:00Z'),
    deletedAt: null,
    ...overrides,
  };
}

function makeService(integration: DecryptedIntegration | null): IntegrationService {
  return {
    findByIdDecrypted: mock(async () => integration),
  } as unknown as IntegrationService;
}

function makeRefreshUseCase(): RefreshIntegrationUseCase {
  return { execute: mock(async () => ({}) as never) } as unknown as RefreshIntegrationUseCase;
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

describe('SalesforceAuthStrategy', () => {
  it('returns cached credentials when token is not expiring', async () => {
    // now = 2026-04-19T00:30:00Z, token expires at 01:00Z → 30 min away, outside 5min window
    const now = new Date('2026-04-19T00:30:00Z').getTime();
    const service = makeService(makeIntegration());
    const refresh = makeRefreshUseCase();
    const fetchMock = mock(async () => new Response());
    const strategy = new SalesforceAuthStrategy({
      integrationService: service,
      refreshUseCase: refresh,
      config: CONFIG,
      fetch: fetchMock,
      now: () => now,
    });

    const creds = await strategy.resolve('int-1');
    expect(creds.accessToken).toBe('valid-access-token');
    expect(creds.instanceUrl).toBe('https://acme.my.salesforce.com');
    expect(creds.apiVersion).toBe('60.0');
    expect(fetchMock).not.toHaveBeenCalled();
    expect(refresh.execute).not.toHaveBeenCalled();
  });

  it('refreshes when token expires within safety window', async () => {
    // now = expiresAt - 2min → inside 5min safety window
    const now = new Date('2026-04-19T00:58:00Z').getTime();
    const service = makeService(makeIntegration());
    const refresh = makeRefreshUseCase();
    const fetchMock = mock(async () =>
      jsonResponse({
        access_token: 'new-access',
        refresh_token: 'new-refresh',
        instance_url: 'https://acme.my.salesforce.com',
        issued_at: String(now),
        expires_in: 3600,
      }),
    );
    const strategy = new SalesforceAuthStrategy({
      integrationService: service,
      refreshUseCase: refresh,
      config: CONFIG,
      fetch: fetchMock,
      now: () => now,
    });

    const creds = await strategy.resolve('int-1');
    expect(creds.accessToken).toBe('new-access');

    // Verify POST to token endpoint with refresh_token grant
    const call = (fetchMock.mock.calls as unknown as unknown[][])[0];
    expect(call?.[0]).toBe('https://login.salesforce.com/services/oauth2/token');
    const init = call?.[1] as RequestInit;
    expect(init.method).toBe('POST');
    expect((init.body as string)).toContain('grant_type=refresh_token');
    expect((init.body as string)).toContain('client_id=test-client-id');
    expect((init.body as string)).toContain('refresh_token=valid-refresh-token');

    // Verify RefreshIntegrationUseCase persisted
    const rc = (refresh.execute as unknown as { mock: { calls: unknown[][] } }).mock.calls[0]?.[0] as {
      accessToken: string;
      refreshToken: string | undefined;
      expiresAt: Date | null | undefined;
    };
    expect(rc.accessToken).toBe('new-access');
    expect(rc.refreshToken).toBe('new-refresh');
    expect(rc.expiresAt instanceof Date).toBe(true);
  });

  it('forceRefresh triggers refresh even when not expiring', async () => {
    const now = new Date('2026-04-19T00:30:00Z').getTime();
    const service = makeService(makeIntegration());
    const refresh = makeRefreshUseCase();
    const fetchMock = mock(async () =>
      jsonResponse({
        access_token: 'forced',
        instance_url: 'https://acme.my.salesforce.com',
        issued_at: String(now),
      }),
    );
    const strategy = new SalesforceAuthStrategy({
      integrationService: service,
      refreshUseCase: refresh,
      config: CONFIG,
      fetch: fetchMock,
      now: () => now,
    });
    await strategy.resolve('int-1', { forceRefresh: true });
    expect(fetchMock).toHaveBeenCalled();
  });

  it('throws IntegrationBrokenError on 400 invalid_grant', async () => {
    const now = new Date('2026-04-19T02:00:00Z').getTime(); // token expired
    const service = makeService(makeIntegration());
    const refresh = makeRefreshUseCase();
    const fetchMock = mock(async () =>
      jsonResponse(
        { error: 'invalid_grant', error_description: 'expired authorization code' },
        400,
      ),
    );
    const strategy = new SalesforceAuthStrategy({
      integrationService: service,
      refreshUseCase: refresh,
      config: CONFIG,
      fetch: fetchMock,
      now: () => now,
    });

    let caught: unknown;
    try {
      await strategy.resolve('int-1');
    } catch (e) {
      caught = e;
    }
    expect(caught).toBeInstanceOf(IntegrationBrokenError);
    expect((caught as IntegrationBrokenError).integrationId).toBe('int-1');
    expect((caught as IntegrationBrokenError).errorCode).toBe('invalid_grant');
  });

  it('throws IntegrationBrokenError when integration has no refresh token', async () => {
    const now = new Date('2026-04-19T02:00:00Z').getTime();
    const service = makeService(makeIntegration({ refreshToken: null }));
    const strategy = new SalesforceAuthStrategy({
      integrationService: service,
      refreshUseCase: makeRefreshUseCase(),
      config: CONFIG,
      fetch: mock(),
      now: () => now,
    });
    await expect(strategy.resolve('int-1')).rejects.toThrow(IntegrationBrokenError);
  });

  it('throws generic error on non-invalid_grant refresh failure', async () => {
    const now = new Date('2026-04-19T02:00:00Z').getTime();
    const service = makeService(makeIntegration());
    const strategy = new SalesforceAuthStrategy({
      integrationService: service,
      refreshUseCase: makeRefreshUseCase(),
      config: CONFIG,
      fetch: mock(async () => jsonResponse({ error: 'server_error' }, 500)),
      now: () => now,
    });
    await expect(strategy.resolve('int-1')).rejects.toThrow(/salesforce-crm token refresh failed/);
  });

  it('throws when integration is not found', async () => {
    const strategy = new SalesforceAuthStrategy({
      integrationService: makeService(null),
      refreshUseCase: makeRefreshUseCase(),
      config: CONFIG,
      fetch: mock(),
      now: () => 0,
    });
    await expect(strategy.resolve('nope')).rejects.toThrow(/not found/);
  });

  it('rejects non-SFDC integrations', async () => {
    const service = makeService(makeIntegration({ provider: 'hubspot-crm' }));
    const strategy = new SalesforceAuthStrategy({
      integrationService: service,
      refreshUseCase: makeRefreshUseCase(),
      config: CONFIG,
      fetch: mock(),
      now: () => 0,
    });
    await expect(strategy.resolve('int-1')).rejects.toThrow(/non-salesforce-crm/);
  });

  it('uses test.salesforce.com when configured for sandbox', async () => {
    const now = new Date('2026-04-19T02:00:00Z').getTime();
    const service = makeService(makeIntegration());
    const fetchMock = mock(async () =>
      jsonResponse({
        access_token: 'sandbox-token',
        instance_url: 'https://acme--sb.sandbox.my.salesforce.com',
        issued_at: String(now),
      }),
    );
    const strategy = new SalesforceAuthStrategy({
      integrationService: service,
      refreshUseCase: makeRefreshUseCase(),
      config: { ...CONFIG, authDomain: 'test.salesforce.com' },
      fetch: fetchMock,
      now: () => now,
    });
    await strategy.resolve('int-1');
    const call = (fetchMock.mock.calls as unknown as unknown[][])[0];
    expect(call?.[0]).toBe('https://test.salesforce.com/services/oauth2/token');
  });

  it('preserves existing refresh token when SFDC omits it', async () => {
    const now = new Date('2026-04-19T02:00:00Z').getTime();
    const service = makeService(makeIntegration());
    const refresh = makeRefreshUseCase();
    const fetchMock = mock(async () =>
      jsonResponse({
        access_token: 'new-access',
        // No refresh_token in the response
        instance_url: 'https://acme.my.salesforce.com',
        issued_at: String(now),
      }),
    );
    const strategy = new SalesforceAuthStrategy({
      integrationService: service,
      refreshUseCase: refresh,
      config: CONFIG,
      fetch: fetchMock,
      now: () => now,
    });
    await strategy.resolve('int-1');
    const refreshCall = (refresh.execute as unknown as { mock: { calls: unknown[][] } }).mock.calls[0]?.[0] as {
      refreshToken: string | undefined;
    };
    expect(refreshCall.refreshToken).toBeUndefined();
  });
});
