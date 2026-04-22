import { describe, expect, it, mock } from 'bun:test';
import {
  StubLoopbackFingerprintStore,
  fingerprintFields,
} from '../../loopback';
import type { CrmCredentials, ICrmPort, IAuthStrategy } from '@integrations/ports/crm.port';
import { WriteCrmFieldUseCase, isOwnEcho } from '../write-crm-field.use-case';
import { SalesforceSessionExpiredError } from '@integrations/adapters/crm';

const CREDS: CrmCredentials = { accessToken: 'tok', instanceUrl: 'url' };

function adapterWith(overrides: Partial<ICrmPort>): ICrmPort {
  return {
    authStrategy: { resolve: async () => CREDS },
    syncCapabilities: { inbound: ['polling'], outbound: ['single'] },
    sync: mock() as unknown as ICrmPort['sync'],
    get: mock() as unknown as ICrmPort['get'],
    backfill: mock() as unknown as ICrmPort['backfill'],
    syncAssociations: mock() as unknown as ICrmPort['syncAssociations'],
    create: mock(async () => ({ externalId: 'id-new' })),
    update: mock(async () => undefined),
    updateMany: mock(async () => undefined),
    describeEntity: mock(async () => []),
    describeStages: mock(async () => []),
    describeRecordTypes: mock(async () => []),
    describePicklists: mock(async () => ({})),
    ...overrides,
  };
}

describe('fingerprintFields', () => {
  it('produces identical hash for key-order-independent equal payloads', () => {
    const a = fingerprintFields({ a: 1, b: 'x', c: true });
    const b = fingerprintFields({ c: true, b: 'x', a: 1 });
    expect(a).toBe(b);
  });
  it('changes when any value changes', () => {
    expect(fingerprintFields({ a: 1 })).not.toBe(fingerprintFields({ a: 2 }));
  });
  it('handles dates, nulls, undefineds consistently', () => {
    const h1 = fingerprintFields({
      d: new Date('2026-01-01T00:00:00Z'),
      n: null,
      u: undefined,
    });
    const h2 = fingerprintFields({ d: new Date('2026-01-01T00:00:00Z'), n: null });
    expect(h1).toBe(h2);
  });
});

describe('StubLoopbackFingerprintStore', () => {
  it('returns null on miss', async () => {
    const store = new StubLoopbackFingerprintStore();
    expect(await store.check('opportunity', 'nope')).toBeNull();
  });
  it('records and retrieves within TTL', async () => {
    const store = new StubLoopbackFingerprintStore({ ttlMs: 60_000 });
    await store.record('opportunity', '006a', 'abc');
    const entry = await store.check('opportunity', '006a');
    expect(entry?.fingerprint).toBe('abc');
  });
  it('expires records past TTL (injected clock)', async () => {
    let now = 1000;
    const store = new StubLoopbackFingerprintStore({ ttlMs: 500, now: () => now });
    await store.record('opportunity', '006a', 'abc');
    now = 1400;
    expect((await store.check('opportunity', '006a'))?.fingerprint).toBe('abc');
    now = 1600;
    expect(await store.check('opportunity', '006a')).toBeNull();
  });
  it('clear removes entries', async () => {
    const store = new StubLoopbackFingerprintStore();
    await store.record('contact', '003a', 'x');
    await store.clear('contact', '003a');
    expect(await store.check('contact', '003a')).toBeNull();
  });
});

describe('WriteCrmFieldUseCase', () => {
  const auth: IAuthStrategy = { resolve: async () => CREDS };

  it('create records a fingerprint under the returned externalId', async () => {
    const createMock = mock(async () => ({ externalId: '006new' }));
    const adapter = adapterWith({ create: createMock });
    const store = new StubLoopbackFingerprintStore();
    const useCase = new WriteCrmFieldUseCase({
      adapter,
      authStrategy: auth,
      fingerprints: store,
    });

    const result = await useCase.create({
      integrationId: 'int-1',
      entityType: 'opportunity',
      fields: { Name: 'Widget', Amount: 1000 },
    });

    expect(result.externalId).toBe('006new');
    const entry = await store.check('opportunity', '006new');
    expect(entry?.fingerprint).toBe(fingerprintFields({ Name: 'Widget', Amount: 1000 }));
  });

  it('update records fingerprint on the supplied externalId', async () => {
    const updateMock = mock(async () => undefined);
    const adapter = adapterWith({ update: updateMock });
    const store = new StubLoopbackFingerprintStore();
    const useCase = new WriteCrmFieldUseCase({
      adapter,
      authStrategy: auth,
      fingerprints: store,
    });

    await useCase.update({
      integrationId: 'int-1',
      entityType: 'contact',
      externalId: '003a',
      fields: { FirstName: 'Jane' },
    });

    expect(updateMock).toHaveBeenCalledTimes(1);
    const entry = await store.check('contact', '003a');
    expect(entry?.fingerprint).toBe(fingerprintFields({ FirstName: 'Jane' }));
  });

  it('updateMany records a fingerprint per row', async () => {
    const updateManyMock = mock(async () => undefined);
    const adapter = adapterWith({ updateMany: updateManyMock });
    const store = new StubLoopbackFingerprintStore();
    const useCase = new WriteCrmFieldUseCase({
      adapter,
      authStrategy: auth,
      fingerprints: store,
    });

    await useCase.updateMany({
      integrationId: 'int-1',
      entityType: 'account',
      records: [
        { externalId: '001a', fields: { Name: 'A' } },
        { externalId: '001b', fields: { Name: 'B' } },
      ],
    });

    expect((await store.check('account', '001a'))?.fingerprint).toBe(
      fingerprintFields({ Name: 'A' }),
    );
    expect((await store.check('account', '001b'))?.fingerprint).toBe(
      fingerprintFields({ Name: 'B' }),
    );
  });

  it('updateMany is a no-op on empty records', async () => {
    const updateManyMock = mock(async () => undefined);
    const adapter = adapterWith({ updateMany: updateManyMock });
    const useCase = new WriteCrmFieldUseCase({
      adapter,
      authStrategy: auth,
      fingerprints: new StubLoopbackFingerprintStore(),
    });
    await useCase.updateMany({ integrationId: 'int-1', entityType: 'contact', records: [] });
    expect(updateManyMock).not.toHaveBeenCalled();
  });

  it('retries once on session expiration', async () => {
    let attempts = 0;
    const resolveSpy = mock(async () => CREDS);
    const retryingAuth: IAuthStrategy = { resolve: resolveSpy };
    const createMock = mock(async () => {
      attempts += 1;
      if (attempts === 1) throw new SalesforceSessionExpiredError();
      return { externalId: '006retry' };
    });
    const adapter = adapterWith({ create: createMock });

    const useCase = new WriteCrmFieldUseCase({
      adapter,
      authStrategy: retryingAuth,
      fingerprints: new StubLoopbackFingerprintStore(),
    });

    const result = await useCase.create({
      integrationId: 'int-1',
      entityType: 'opportunity',
      fields: { Name: 'X' },
    });

    expect(result.externalId).toBe('006retry');
    expect(createMock).toHaveBeenCalledTimes(2);
    expect(resolveSpy).toHaveBeenCalledTimes(2);
  });
});

describe('isOwnEcho', () => {
  it('returns false when no fingerprint stored', async () => {
    const store = new StubLoopbackFingerprintStore();
    expect(await isOwnEcho(store, 'opportunity', '006a', { Name: 'X' })).toBe(false);
  });

  it('returns true when fingerprint matches and clears it (single-shot)', async () => {
    const store = new StubLoopbackFingerprintStore();
    const fields = { Name: 'X', Amount: 1 };
    await store.record('opportunity', '006a', fingerprintFields(fields));
    expect(await isOwnEcho(store, 'opportunity', '006a', fields)).toBe(true);
    // Fingerprint cleared, next call returns false
    expect(await isOwnEcho(store, 'opportunity', '006a', fields)).toBe(false);
  });

  it('returns false when fingerprint differs (user edit after our write)', async () => {
    const store = new StubLoopbackFingerprintStore();
    await store.record('opportunity', '006a', fingerprintFields({ Name: 'X' }));
    expect(await isOwnEcho(store, 'opportunity', '006a', { Name: 'Y' })).toBe(false);
    // Still there — NOT cleared on mismatch
    const entry = await store.check('opportunity', '006a');
    expect(entry).not.toBeNull();
  });
});
