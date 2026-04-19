import { describe, expect, it, mock } from 'bun:test';
import type { IntegrationService } from '../../integration.service';
import type { IntegrationRepository } from '../../integration.repository';
import type { Integration } from '../../integration.entity';
import { ConnectIntegrationUseCase } from '../connect-integration.use-case';
import { DisconnectIntegrationUseCase } from '../disconnect-integration.use-case';
import { RefreshIntegrationUseCase } from '../refresh-integration.use-case';
import { ListUserIntegrationsUseCase } from '../list-user-integrations.use-case';

function fakeRow(partial: Partial<Integration> = {}): Integration {
  return {
    id: 'int-1',
    userId: 'u1',
    provider: 'salesforce-crm',
    externalAccountId: null,
    accessToken: 'cipher:x',
    refreshToken: null,
    expiresAt: null,
    providerMetadata: {},
    createdAt: new Date('2026-04-19T00:00:00Z'),
    updatedAt: new Date('2026-04-19T00:00:00Z'),
    deletedAt: null,
    ...partial,
  };
}

function makeService(overrides: Partial<IntegrationService> = {}): IntegrationService {
  return {
    encryptToken: mock(async (p: string) => `cipher:${p}`),
    create: mock(async (input: Partial<Integration>) => fakeRow(input)),
    update: mock(async (id: string, patch: Partial<Integration>) => fakeRow({ id, ...patch })),
    delete: mock(async (_id: string) => undefined),
    ...overrides,
  } as unknown as IntegrationService;
}

describe('ConnectIntegrationUseCase', () => {
  it('encrypts access + refresh tokens before persisting', async () => {
    const service = makeService();
    const useCase = new ConnectIntegrationUseCase(service);
    const row = await useCase.execute({
      userId: 'u1',
      provider: 'salesforce-crm',
      accessToken: 'plain-access',
      refreshToken: 'plain-refresh',
      externalAccountId: '00Dxx',
      expiresAt: new Date('2026-04-20T00:00:00Z'),
      providerMetadata: { orgName: 'Acme' },
    });
    const createCall = (service.create as unknown as { mock: { calls: unknown[][] } }).mock.calls[0]?.[0] as Partial<Integration>;
    expect(createCall.accessToken).toBe('cipher:plain-access');
    expect(createCall.refreshToken).toBe('cipher:plain-refresh');
    expect(createCall.externalAccountId).toBe('00Dxx');
    expect(row.id).toBe('int-1');
  });
  it('leaves refresh token null when not provided', async () => {
    const service = makeService();
    const useCase = new ConnectIntegrationUseCase(service);
    await useCase.execute({ userId: 'u1', provider: 'salesforce-crm', accessToken: 'a' });
    const createCall = (service.create as unknown as { mock: { calls: unknown[][] } }).mock.calls[0]?.[0] as Partial<Integration>;
    expect(createCall.refreshToken).toBeNull();
  });
});

describe('DisconnectIntegrationUseCase', () => {
  it('calls service.delete with the integration id', async () => {
    const service = makeService();
    const useCase = new DisconnectIntegrationUseCase(service);
    await useCase.execute('int-abc');
    expect(service.delete).toHaveBeenCalledWith('int-abc');
  });
});

describe('RefreshIntegrationUseCase', () => {
  it('encrypts new access token and preserves refresh when absent', async () => {
    const service = makeService();
    const useCase = new RefreshIntegrationUseCase(service);
    await useCase.execute({
      integrationId: 'int-1',
      accessToken: 'new-access',
      expiresAt: new Date('2026-04-21T00:00:00Z'),
    });
    const [id, patch] = (service.update as unknown as { mock: { calls: unknown[][] } }).mock.calls[0] as [string, Partial<Integration>];
    expect(id).toBe('int-1');
    expect(patch.accessToken).toBe('cipher:new-access');
    expect(patch.refreshToken).toBeUndefined();
  });
  it('encrypts refresh token when provided', async () => {
    const service = makeService();
    const useCase = new RefreshIntegrationUseCase(service);
    await useCase.execute({
      integrationId: 'int-1',
      accessToken: 'a',
      refreshToken: 'new-refresh',
    });
    const [, patch] = (service.update as unknown as { mock: { calls: unknown[][] } }).mock.calls[0] as [string, Partial<Integration>];
    expect(patch.refreshToken).toBe('cipher:new-refresh');
  });
});

describe('ListUserIntegrationsUseCase', () => {
  it('strips token columns from the list response', async () => {
    const repo = {
      findActiveByUser: mock(async () => [
        fakeRow({ id: 'a', accessToken: 'cipher:AAA', refreshToken: 'cipher:RRR' }),
        fakeRow({ id: 'b', provider: 'hubspot-crm', accessToken: 'cipher:BBB' }),
      ]),
    } as unknown as IntegrationRepository;
    const useCase = new ListUserIntegrationsUseCase(repo);
    const rows = await useCase.execute('u1');
    expect(rows).toHaveLength(2);
    for (const row of rows) {
      expect(row).not.toHaveProperty('accessToken');
      expect(row).not.toHaveProperty('refreshToken');
    }
    expect(rows[0]?.provider).toBe('salesforce-crm');
    expect(rows[1]?.provider).toBe('hubspot-crm');
  });
});
