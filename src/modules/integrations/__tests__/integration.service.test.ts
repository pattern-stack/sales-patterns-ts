import { describe, expect, it, mock } from 'bun:test';
import type { IEncryptionKey } from '@shared/crypto';
import { IntegrationService } from '../integration.service';
import type { IntegrationRepository } from '../integration.repository';
import type { Integration } from '../integration.entity';

function makeRepo(row: Integration | null): IntegrationRepository {
  return {
    findByUserIdAndProvider: mock(async () => row),
  } as unknown as IntegrationRepository;
}

function makeKey(): IEncryptionKey {
  // Trivial reversible cipher for the test: prefix 'cipher:' on encrypt,
  // strip on decrypt. Validates the service calls encrypt/decrypt in
  // the expected places without exercising AES.
  return {
    encrypt: mock(async (p: string) => `cipher:${p}`),
    decrypt: mock(async (c: string) => {
      if (!c.startsWith('cipher:')) throw new Error('bad ciphertext');
      return c.slice('cipher:'.length);
    }),
  };
}

function fakeRow(overrides: Partial<Integration> = {}): Integration {
  return {
    id: 'int-1',
    userId: 'u1',
    provider: 'salesforce-crm',
    externalAccountId: '00Dxx',
    accessToken: 'cipher:plain-access',
    refreshToken: 'cipher:plain-refresh',
    expiresAt: null,
    providerMetadata: {},
    createdAt: new Date('2026-04-19T00:00:00Z'),
    updatedAt: new Date('2026-04-19T00:00:00Z'),
    deletedAt: null,
    ...overrides,
  };
}

describe('IntegrationService.findByUserAndProviderDecrypted', () => {
  it('returns null when no row exists', async () => {
    const repo = makeRepo(null);
    const service = new IntegrationService(repo, makeKey());
    expect(await service.findByUserAndProviderDecrypted('u1', 'salesforce-crm')).toBeNull();
  });

  it('decrypts access + refresh tokens when both present', async () => {
    const repo = makeRepo(fakeRow());
    const service = new IntegrationService(repo, makeKey());
    const row = await service.findByUserAndProviderDecrypted('u1', 'salesforce-crm');
    expect(row?.accessToken).toBe('plain-access');
    expect(row?.refreshToken).toBe('plain-refresh');
  });

  it('leaves refresh null when the row has no refresh token', async () => {
    const repo = makeRepo(fakeRow({ refreshToken: null }));
    const service = new IntegrationService(repo, makeKey());
    const row = await service.findByUserAndProviderDecrypted('u1', 'salesforce-crm');
    expect(row?.accessToken).toBe('plain-access');
    expect(row?.refreshToken).toBeNull();
  });
});
