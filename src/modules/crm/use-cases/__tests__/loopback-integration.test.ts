import { describe, expect, it, mock } from 'bun:test';
import type {
  CanonicalCrmRecordFor,
  CrmCredentials,
  CrmSyncConfig,
  IAuthStrategy,
  ICrmPort,
  SyncResult,
} from '@integrations/ports/crm.port';
import type { CrmEntityType, CrmSyncCursor } from '@integrations/ports/crm-types';
import { StubLoopbackFingerprintStore } from '../../loopback';
import { StubSyncSubscriptionStore } from '../../subscriptions';
import { SyncCrmEntitiesUseCase } from '../sync-crm-entities.use-case';
import { WriteCrmFieldUseCase } from '../write-crm-field.use-case';
import {
  type AccountSyncPort,
  type ContactSyncPort,
  type FieldValueSyncPort,
  type OpportunityContactAssociationSyncPort,
  type OpportunitySyncPort,
  type TransactionRunner,
} from '../sync-crm-entities.contracts';

/**
 * B7 convergence test: WriteCrmFieldUseCase + SyncCrmEntitiesUseCase share
 * a fingerprint store. After an outbound write, the same payload arriving
 * via inbound sync must be suppressed (single-shot).
 */

const CREDS: CrmCredentials = { accessToken: 'tok', instanceUrl: 'url' };

function makeDeps() {
  const opportunities: OpportunitySyncPort = {
    findByUserIdAndExternalId: mock(async () => null),
    create: mock(async (w) => ({ id: `opp-${w.externalId}`, externalId: w.externalId })),
    update: mock(async (id) => ({ id })),
  };
  const accounts: AccountSyncPort = {
    findByUserIdAndExternalId: mock(async () => null),
    create: mock(async (w) => ({ id: `acc-${w.externalId}`, externalId: w.externalId })),
    update: mock(async (id) => ({ id })),
  };
  const contacts: ContactSyncPort = {
    findByUserIdAndExternalId: mock(async () => null),
    create: mock(async (w) => ({ id: `con-${w.externalId}`, externalId: w.externalId })),
    update: mock(async (id) => ({ id })),
  };
  const fieldValues: FieldValueSyncPort = {
    upsertFieldsForEntity: mock(async () => undefined),
  };
  const opportunityContacts: OpportunityContactAssociationSyncPort = {
    upsert: mock(async () => undefined),
  };
  const tx: TransactionRunner = { run: async (op) => op() };
  const authStrategy: IAuthStrategy = { resolve: async () => CREDS };
  return { opportunities, accounts, contacts, fieldValues, opportunityContacts, tx, authStrategy };
}

function makeAdapterForOpportunityEcho(
  echoedFields: Record<string, unknown>,
): ICrmPort {
  const oppRecord: CanonicalCrmRecordFor<'opportunity'> = {
    type: 'opportunity',
    externalId: '006echo',
    lastModifiedAt: new Date('2026-04-18T12:00:00Z'),
    fields: echoedFields,
    providerMetadata: {},
    name: 'Echo Deal',
    stage: null,
    amount: null,
    closeDate: null,
    isClosed: false,
    isWon: false,
    ownerExternalId: null,
    pipelineExternalId: 'default',
    accountExternalId: null,
    recordTypeExternalId: null,
  };
  const byType: Record<CrmEntityType, CanonicalCrmRecordFor<CrmEntityType>[]> = {
    account: [],
    contact: [],
    opportunity: [oppRecord],
  };
  return {
    authStrategy: { resolve: async () => CREDS },
    syncCapabilities: { inbound: ['polling'], outbound: ['single', 'batch'] },
    sync: (async <T extends CrmEntityType>(
      _c: CrmCredentials,
      entityType: T,
      _cursor: CrmSyncCursor,
      _config?: CrmSyncConfig,
    ): Promise<SyncResult<CanonicalCrmRecordFor<T>, CrmSyncCursor>> => ({
      records: byType[entityType] as CanonicalCrmRecordFor<T>[],
      cursor: {},
      hasMore: false,
    })) as unknown as ICrmPort['sync'],
    get: mock(async () => null) as unknown as ICrmPort['get'],
    backfill: mock(async () => ({ records: [], cursor: {}, hasMore: false })) as unknown as ICrmPort['backfill'],
    syncAssociations: mock(async () => ({
      records: [],
      cursor: {},
      hasMore: false,
    })) as unknown as ICrmPort['syncAssociations'],
    create: mock(async () => ({ externalId: '006echo' })),
    update: mock(async () => undefined),
    updateMany: mock(async () => undefined),
    describeEntity: mock(async () => []),
    describeStages: mock(async () => []),
    describeRecordTypes: mock(async () => []),
    describePicklists: mock(async () => ({})),
  };
}

describe('B7 loopback integration', () => {
  it('outbound create → inbound sync skips own echo', async () => {
    const fingerprints = new StubLoopbackFingerprintStore();
    const echoedFields = { Name: 'Echo Deal', Amount: 1000 };

    const adapter = makeAdapterForOpportunityEcho(echoedFields);
    const deps = makeDeps();

    const write = new WriteCrmFieldUseCase({
      adapter,
      authStrategy: deps.authStrategy,
      fingerprints,
    });
    const sync = new SyncCrmEntitiesUseCase({
      adapter,
      subscriptions: new StubSyncSubscriptionStore(),
      fingerprints,
      ...deps,
      graph: {
        entities: ['opportunity'],
        edges: [],
        associations: [],
      },
    });

    // 1. Outbound write records a fingerprint
    await write.create({
      integrationId: 'int-1',
      entityType: 'opportunity',
      fields: echoedFields,
    });

    // 2. Inbound sync receives the same payload → should skip
    const result = await sync.execute({
      integrationId: 'int-1',
      userId: 'u1',
      provider: 'salesforce-crm',
    });

    expect(result.counts.opportunity).toBe(1); // record came through adapter
    expect(deps.opportunities.create).not.toHaveBeenCalled(); // but wasn't persisted
    expect(deps.fieldValues.upsertFieldsForEntity).not.toHaveBeenCalled();
  });

  it('outbound create → inbound with different fields persists normally', async () => {
    const fingerprints = new StubLoopbackFingerprintStore();
    const outboundFields = { Name: 'Outbound', Amount: 100 };
    const inboundFields = { Name: 'User-Edited', Amount: 200 };

    const adapter = makeAdapterForOpportunityEcho(inboundFields);
    const deps = makeDeps();

    const write = new WriteCrmFieldUseCase({
      adapter,
      authStrategy: deps.authStrategy,
      fingerprints,
    });
    const sync = new SyncCrmEntitiesUseCase({
      adapter,
      subscriptions: new StubSyncSubscriptionStore(),
      fingerprints,
      ...deps,
      graph: { entities: ['opportunity'], edges: [], associations: [] },
    });

    await write.create({
      integrationId: 'int-1',
      entityType: 'opportunity',
      fields: outboundFields,
    });
    await sync.execute({ integrationId: 'int-1', userId: 'u1', provider: 'salesforce-crm' });

    // User edited the record → fingerprint mismatch → persisted
    expect(deps.opportunities.create).toHaveBeenCalledTimes(1);
  });

  it('echo suppression is single-shot — second inbound with same fields persists', async () => {
    const fingerprints = new StubLoopbackFingerprintStore();
    const echoedFields = { Name: 'Single Shot', Amount: 1 };

    const adapter = makeAdapterForOpportunityEcho(echoedFields);
    const deps = makeDeps();

    const write = new WriteCrmFieldUseCase({
      adapter,
      authStrategy: deps.authStrategy,
      fingerprints,
    });
    const sync = new SyncCrmEntitiesUseCase({
      adapter,
      subscriptions: new StubSyncSubscriptionStore(),
      fingerprints,
      ...deps,
      graph: { entities: ['opportunity'], edges: [], associations: [] },
    });

    await write.create({ integrationId: 'int-1', entityType: 'opportunity', fields: echoedFields });

    // First sync → echo suppressed
    await sync.execute({ integrationId: 'int-1', userId: 'u1', provider: 'salesforce-crm' });
    expect(deps.opportunities.create).not.toHaveBeenCalled();

    // Second sync with same payload → fingerprint cleared → persists
    await sync.execute({ integrationId: 'int-1', userId: 'u1', provider: 'salesforce-crm' });
    expect(deps.opportunities.create).toHaveBeenCalledTimes(1);
  });
});
