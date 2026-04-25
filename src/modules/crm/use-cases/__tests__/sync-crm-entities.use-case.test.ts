import { describe, expect, it, mock } from 'bun:test';
import type {
  CanonicalAccount,
  CanonicalAssociation,
  CanonicalContact,
  CanonicalOpportunity,
} from '@integrations/canonical/crm';
import type {
  BackfillFilters,
  BackfillOptions,
  CanonicalCrmRecordFor,
  CrmCredentials,
  CrmSyncConfig,
  IAuthStrategy,
  ICrmPort,
  SyncResult,
} from '@integrations/ports/crm.port';
import type {
  CrmAssociationType,
  CrmEntityType,
  CrmSyncCursor,
} from '@integrations/ports/crm-types';
import { StubSyncSubscriptionStore } from '../../subscriptions';
import {
  type AccountSyncPort,
  type ContactSyncPort,
  type FieldValueSyncPort,
  type OpportunityContactAssociationSyncPort,
  type OpportunitySyncPort,
  type TransactionRunner,
} from '../sync-crm-entities.contracts';
import { SyncCrmEntitiesUseCase } from '../sync-crm-entities.use-case';

const CREDS: CrmCredentials = { accessToken: 'tok', instanceUrl: 'https://ex' };

const account: CanonicalAccount = {
  type: 'account',
  externalId: '001a',
  lastModifiedAt: new Date('2026-04-18T10:00:00Z'),
  fields: { Industry: 'SaaS' },
  providerMetadata: {},
  name: 'Acme',
  website: 'https://acme.example',
  parentAccountExternalId: null,
};

const contact: CanonicalContact = {
  type: 'contact',
  externalId: '003a',
  lastModifiedAt: new Date('2026-04-18T11:00:00Z'),
  fields: { Title: 'VP Sales' },
  providerMetadata: {},
  firstName: 'Jane',
  lastName: 'Doe',
  email: 'jane@example.com',
  accountExternalId: '001a',
};

const opportunity: CanonicalOpportunity = {
  type: 'opportunity',
  externalId: '006a',
  lastModifiedAt: new Date('2026-04-18T12:00:00Z'),
  fields: { ARR__c: 50000 },
  providerMetadata: {},
  name: 'Acme Deal',
  stage: 'Proposal',
  amount: 50000,
  closeDate: new Date('2026-07-01'),
  isClosed: false,
  pipelineExternalId: 'default',
  isWon: false,
  ownerExternalId: '005a',
  accountExternalId: '001a',
  recordTypeExternalId: null,
};

const association: CanonicalAssociation = {
  type: 'opportunity_contact',
  externalId: 'r1',
  sourceExternalId: '006a',
  targetExternalId: '003a',
  metadata: { role: 'Champion', isPrimary: true },
};

function makeAdapter(): ICrmPort & {
  _syncSpy: ReturnType<typeof mock>;
  _assocSpy: ReturnType<typeof mock>;
} {
  const byType: Record<CrmEntityType, CanonicalCrmRecordFor<CrmEntityType>[]> = {
    account: [account],
    contact: [contact],
    opportunity: [opportunity],
  };
  const syncSpy = mock(
    async <T extends CrmEntityType>(
      _c: CrmCredentials,
      entityType: T,
      cursor: CrmSyncCursor,
      _config?: CrmSyncConfig,
    ): Promise<SyncResult<CanonicalCrmRecordFor<T>, CrmSyncCursor>> => ({
      records: byType[entityType] as CanonicalCrmRecordFor<T>[],
      cursor: { ...cursor, [entityType]: `${entityType}-cursor` },
      hasMore: false,
    }),
  );
  const assocSpy = mock(
    async (
      _c: CrmCredentials,
      _type: CrmAssociationType,
      cursor: CrmSyncCursor,
    ): Promise<SyncResult<CanonicalAssociation, CrmSyncCursor>> => ({
      records: [association],
      cursor: { ...cursor, opportunity_contact: 'oc-cursor' },
      hasMore: false,
    }),
  );
  return {
    authStrategy: { resolve: async () => CREDS },
    syncCapabilities: { inbound: ['polling'], outbound: ['single'] },
    sync: syncSpy as unknown as ICrmPort['sync'],
    get: mock(async () => null) as unknown as ICrmPort['get'],
    backfill: mock(async (_c: CrmCredentials, _type: CrmEntityType, _filters: BackfillFilters, _opts?: BackfillOptions) => ({
      records: [],
      cursor: {},
      hasMore: false,
    })) as unknown as ICrmPort['backfill'],
    syncAssociations: assocSpy as unknown as ICrmPort['syncAssociations'],
    create: mock(async () => ({ externalId: 'new' })),
    update: mock(async () => undefined),
    updateMany: mock(async () => undefined),
    describeEntity: mock(async () => []),
    describeStages: mock(async () => []),
    describeRecordTypes: mock(async () => []),
    describePicklists: mock(async () => ({})),
    _syncSpy: syncSpy,
    _assocSpy: assocSpy,
  };
}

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
    upsertFieldsForEntity: mock(async () => true),
  };
  const opportunityContacts: OpportunityContactAssociationSyncPort = {
    upsert: mock(async () => undefined),
  };
  const tx: TransactionRunner = { run: async (op) => op() };
  const authStrategy: IAuthStrategy = { resolve: mock(async () => CREDS) };
  return {
    opportunities,
    accounts,
    contacts,
    fieldValues,
    opportunityContacts,
    tx,
    authStrategy,
  };
}

describe('SyncCrmEntitiesUseCase', () => {
  it('syncs in topological order and resolves account FK on opportunity', async () => {
    const adapter = makeAdapter();
    const deps = makeDeps();
    const subscriptions = new StubSyncSubscriptionStore();
    const useCase = new SyncCrmEntitiesUseCase({ adapter, subscriptions, ...deps });

    const result = await useCase.execute({
      integrationId: 'int-1',
      userId: 'user-1',
      provider: 'salesforce-crm',
    });

    expect(result.counts).toEqual({
      account: 1,
      contact: 1,
      opportunity: 1,
      opportunity_contact: 1,
    });

    // Account created first, opportunity wrote with resolved accountId
    const oppCreate = (deps.opportunities.create as unknown as { mock: { calls: unknown[][] } }).mock.calls;
    const oppWrite = oppCreate[0]?.[0] as { accountId: string | null };
    expect(oppWrite.accountId).toBe('acc-001a');

    // Field value dual-write invoked for each entity
    expect(deps.fieldValues.upsertFieldsForEntity).toHaveBeenCalledTimes(3);

    // Association recorded
    expect(deps.opportunityContacts.upsert).toHaveBeenCalledTimes(1);
    const assocCall = (deps.opportunityContacts.upsert as unknown as { mock: { calls: unknown[][] } }).mock.calls[0]?.[0] as {
      role: string | null;
      isPrimary: boolean;
    };
    expect(assocCall.role).toBe('Champion');
    expect(assocCall.isPrimary).toBe(true);

    // Cursor persisted across all entity types + association
    expect(await subscriptions.get('int-1', 'account')).not.toBeNull();
    expect(await subscriptions.get('int-1', 'opportunity_contact')).not.toBeNull();

    // Merged cursor carries entries from each type
    expect(result.cursor.account).toBe('account-cursor');
    expect(result.cursor.opportunity_contact).toBe('oc-cursor');
  });

  it('updates existing entity when findByUserIdAndExternalId returns a row', async () => {
    const adapter = makeAdapter();
    const deps = makeDeps();
    // Existing row whose columns differ from incoming canonical → triggers update().
    // (`accountChanged` returns true when any of name/website/parentAccountId differ.)
    deps.accounts.findByUserIdAndExternalId = mock(async () => ({
      id: 'existing-acc',
      name: 'Stale Name',
      website: null,
      parentAccountId: null,
    }));
    const useCase = new SyncCrmEntitiesUseCase({
      adapter,
      subscriptions: new StubSyncSubscriptionStore(),
      ...deps,
    });

    await useCase.execute({ integrationId: 'int-1', userId: 'user-1', provider: 'salesforce-crm' });

    expect(deps.accounts.create).not.toHaveBeenCalled();
    expect(deps.accounts.update).toHaveBeenCalledTimes(1);
    const [id] = (deps.accounts.update as unknown as { mock: { calls: unknown[][] } }).mock.calls[0] as [string];
    expect(id).toBe('existing-acc');
  });

  it('passes the stored cursor back to the adapter on subsequent run', async () => {
    const adapter = makeAdapter();
    const deps = makeDeps();
    const subscriptions = new StubSyncSubscriptionStore();
    // Seed a prior cursor so the use case advances from a known watermark
    await subscriptions.put('int-1', 'account', { account: '2026-04-01T00:00:00Z' });
    const useCase = new SyncCrmEntitiesUseCase({ adapter, subscriptions, ...deps });
    await useCase.execute({ integrationId: 'int-1', userId: 'user-1', provider: 'salesforce-crm' });

    const firstCall = (adapter._syncSpy.mock.calls as unknown as unknown[][])[0];
    // Call shape: [creds, entityType, cursor, config?]
    expect(firstCall?.[1]).toBe('account');
    expect((firstCall?.[2] as CrmSyncCursor).account).toBe('2026-04-01T00:00:00Z');
  });

  it('skips association post-pass when graph has no associations', async () => {
    const adapter = makeAdapter();
    const deps = makeDeps();
    const useCase = new SyncCrmEntitiesUseCase({
      adapter,
      subscriptions: new StubSyncSubscriptionStore(),
      ...deps,
      graph: { entities: ['account'], edges: [], associations: [] },
    });
    const result = await useCase.execute({
      integrationId: 'int-1',
      userId: 'user-1',
      provider: 'salesforce-crm',
    });
    expect(adapter._assocSpy).not.toHaveBeenCalled();
    expect(result.counts.opportunity_contact).toBe(0);
  });

  it('wraps entity persistence in the transaction runner', async () => {
    const adapter = makeAdapter();
    const deps = makeDeps();
    const runSpy = mock(async (op: () => Promise<unknown>) => op());
    const useCase = new SyncCrmEntitiesUseCase({
      adapter,
      subscriptions: new StubSyncSubscriptionStore(),
      ...deps,
      tx: { run: runSpy as unknown as TransactionRunner["run"] },
    });
    await useCase.execute({ integrationId: 'int-1', userId: 'user-1', provider: 'salesforce-crm' });
    // One tx per entity type with records (3) + one for associations
    expect(runSpy).toHaveBeenCalledTimes(4);
  });
});
