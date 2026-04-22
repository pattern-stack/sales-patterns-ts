import { describe, expect, it, mock } from 'bun:test';
import type { Connection } from '@jsforce/jsforce-node';
import { SalesforceCrmAdapter } from '../salesforce-crm.adapter';
import { StubAuthStrategy } from '@integrations/auth';
import type { CrmCredentials, IAuthStrategy } from '@integrations/ports/crm.port';

function makeQueryBuilder(records: unknown[]) {
  const builder: {
    scanAll: (b: boolean) => typeof builder;
    then: (cb: (v: unknown) => unknown) => Promise<unknown>;
  } = {
    scanAll: () => builder,
    then: (cb) => Promise.resolve({ done: true, records }).then(cb),
  };
  return builder;
}

function makeConnection(parts: {
  query?: ReturnType<typeof mock>;
  sobject?: ReturnType<typeof mock>;
  describe?: ReturnType<typeof mock>;
  bulk2?: unknown;
}): Connection {
  return parts as unknown as Connection;
}

const CREDS: CrmCredentials = {
  accessToken: 'tok',
  instanceUrl: 'https://example.my.salesforce.com',
  apiVersion: '60.0',
};

describe('SalesforceCrmAdapter', () => {
  it('sync returns canonical opportunities with advanced cursor', async () => {
    const query = mock(() =>
      makeQueryBuilder([
        {
          attributes: { type: 'Opportunity', url: '/' },
          Id: '006a',
          Name: 'Deal A',
          StageName: 'Discovery',
          Amount: 100,
          CloseDate: '2026-05-01',
          IsClosed: false,
          IsWon: false,
          OwnerId: '005',
          AccountId: '001',
          RecordTypeId: '012',
          LastModifiedDate: '2026-04-18T10:00:00.000Z',
          SystemModstamp: '2026-04-18T10:00:00.000Z',
        },
        {
          attributes: { type: 'Opportunity', url: '/' },
          Id: '006b',
          Name: 'Deal B',
          StageName: 'Proposal',
          LastModifiedDate: '2026-04-18T11:00:00.000Z',
          SystemModstamp: '2026-04-18T11:00:00.000Z',
        },
      ]),
    );
    const conn = makeConnection({ query });
    const auth: IAuthStrategy = { resolve: mock(async () => CREDS) };
    const adapter = new SalesforceCrmAdapter({
      authStrategy: auth,
      connectionFactory: () => conn,
    });

    const result = await adapter.sync(CREDS, 'opportunity', {});
    expect(result.records).toHaveLength(2);
    expect(result.records[0]?.name).toBe('Deal A');
    expect(result.cursor.opportunity).toBe('2026-04-18T11:00:00.000Z');
    // SOQL shape: should contain core field list and FROM Opportunity
    const soql = (query.mock.calls as unknown as unknown[][])[0]?.[0] as string;
    expect(soql).toMatch(/SELECT .+ FROM Opportunity/);
    expect(soql).toMatch(/ORDER BY SystemModstamp ASC/);
  });

  it('sync applies since-cursor in WHERE clause', async () => {
    const query = mock(() => makeQueryBuilder([]));
    const conn = makeConnection({ query });
    const adapter = new SalesforceCrmAdapter({
      authStrategy: { resolve: mock(async () => CREDS) },
      connectionFactory: () => conn,
    });
    await adapter.sync(CREDS, 'account', { account: '2026-04-01T00:00:00Z' });
    const soql = (query.mock.calls as unknown as unknown[][])[0]?.[0] as string;
    expect(soql).toContain('WHERE SystemModstamp > 2026-04-01T00:00:00Z');
    expect(soql).toContain('FROM Account');
  });

  it('get delegates to retrieve and returns null on missing', async () => {
    const retrieve = mock(async () => undefined);
    const sobject = mock(() => ({ retrieve }));
    const conn = makeConnection({ sobject });
    const adapter = new SalesforceCrmAdapter({
      authStrategy: { resolve: mock(async () => CREDS) },
      connectionFactory: () => conn,
    });
    const result = await adapter.get(CREDS, 'contact', '003missing');
    expect(result).toBeNull();
    expect(sobject).toHaveBeenCalledWith('Contact');
  });

  it('create returns externalId from save result', async () => {
    const create = mock(async () => ({ id: '006new', success: true, errors: [] }));
    const sobject = mock(() => ({ create }));
    const conn = makeConnection({ sobject });
    const adapter = new SalesforceCrmAdapter({
      authStrategy: { resolve: mock(async () => CREDS) },
      connectionFactory: () => conn,
    });
    const result = await adapter.create(CREDS, 'opportunity', { Name: 'New' });
    expect(result.externalId).toBe('006new');
    expect(sobject).toHaveBeenCalledWith('Opportunity');
  });

  it('updateMany under 200 uses REST loop', async () => {
    const update = mock(async () => ({ id: 'x', success: true, errors: [] }));
    const sobject = mock(() => ({ update }));
    const conn = makeConnection({ sobject });
    const adapter = new SalesforceCrmAdapter({
      authStrategy: { resolve: mock(async () => CREDS) },
      connectionFactory: () => conn,
    });
    await adapter.updateMany(CREDS, 'opportunity', [
      { externalId: '006a', fields: { Name: 'A' } },
      { externalId: '006b', fields: { Name: 'B' } },
    ]);
    expect(update).toHaveBeenCalledTimes(2);
  });

  it('updateMany at 200+ uses Bulk loadData', async () => {
    const ingestJob = {
      open: mock(async () => ({})),
      uploadData: mock(async () => undefined),
      close: mock(async () => undefined),
      poll: mock(async () => undefined),
      check: mock(async () => ({ id: '750', state: 'JobComplete' })),
    };
    const createJob = mock(() => ingestJob);
    const conn = makeConnection({ bulk2: { createJob, job: mock(() => ingestJob) } });
    const adapter = new SalesforceCrmAdapter({
      authStrategy: { resolve: mock(async () => CREDS) },
      connectionFactory: () => conn,
    });
    const records = Array.from({ length: 200 }, (_, i) => ({
      externalId: `006${i}`,
      fields: { Name: `Row ${i}` },
    }));
    await adapter.updateMany(CREDS, 'opportunity', records);
    expect(createJob).toHaveBeenCalledTimes(1);
    expect(ingestJob.uploadData).toHaveBeenCalledTimes(1);
    const csv = (ingestJob.uploadData.mock.calls as unknown as unknown[][])[0]?.[0] as string;
    expect(csv.split('\n')[0]).toContain('Id,Name');
    expect(csv.split('\n')).toHaveLength(202); // header + 200 rows + trailing newline
  });

  it('describeEntity returns canonical descriptors', async () => {
    const describe = mock(async () => ({
      fields: [
        {
          name: 'Amount',
          label: 'Amount',
          type: 'currency',
          custom: false,
          nillable: true,
          updateable: true,
          createable: true,
          picklistValues: [],
          referenceTo: [],
        },
      ],
      recordTypeInfos: [],
    }));
    const conn = makeConnection({ describe });
    const adapter = new SalesforceCrmAdapter({
      authStrategy: { resolve: mock(async () => CREDS) },
      connectionFactory: () => conn,
    });
    const result = await adapter.describeEntity(CREDS, 'opportunity');
    expect(result).toHaveLength(1);
    expect(result[0]?.key).toBe('Amount');
    expect(result[0]?.isRequired).toBe(false);
  });

  it('describeStages suggests canonical state for each row', async () => {
    const query = mock(() =>
      makeQueryBuilder([
        { Id: 's1', MasterLabel: 'Prospecting', SortOrder: 1, IsClosed: false, IsWon: false, DefaultProbability: 10 },
        { Id: 's2', MasterLabel: 'Closed Won', SortOrder: 7, IsClosed: true, IsWon: true, DefaultProbability: 100 },
      ]),
    );
    const conn = makeConnection({ query });
    const adapter = new SalesforceCrmAdapter({
      authStrategy: { resolve: mock(async () => CREDS) },
      connectionFactory: () => conn,
    });
    const stages = await adapter.describeStages(CREDS);
    expect(stages).toHaveLength(2);
    expect(stages[0]?.canonicalState).toBe('qualifying');
    expect(stages[1]?.canonicalState).toBe('closed_won');
    expect(stages[1]?.probability).toBe(100);
  });

  it('syncAssociations yields OpportunityContactRole mappings', async () => {
    const query = mock(() =>
      makeQueryBuilder([
        {
          attributes: { type: 'OpportunityContactRole', url: '/' },
          Id: 'r1',
          OpportunityId: '006a',
          ContactId: '003a',
          Role: 'Champion',
          IsPrimary: true,
          SystemModstamp: '2026-04-18T10:00:00.000Z',
        },
      ]),
    );
    const conn = makeConnection({ query });
    const adapter = new SalesforceCrmAdapter({
      authStrategy: { resolve: mock(async () => CREDS) },
      connectionFactory: () => conn,
    });
    const result = await adapter.syncAssociations(CREDS, 'opportunity_contact', {});
    expect(result.records).toHaveLength(1);
    expect(result.records[0]?.sourceExternalId).toBe('006a');
    expect(result.records[0]?.metadata.role).toBe('Champion');
    expect(result.cursor.opportunity_contact).toBe('2026-04-18T10:00:00.000Z');
  });

  it('rejects unknown association types', async () => {
    const adapter = new SalesforceCrmAdapter({
      authStrategy: { resolve: mock(async () => CREDS) },
      connectionFactory: () => makeConnection({}),
    });
    await expect(
      adapter.syncAssociations(CREDS, 'bogus' as 'opportunity_contact', {}),
    ).rejects.toThrow(/Unsupported association/);
  });

  it('object mapping honors custom override (ADR-4)', async () => {
    const query = mock(() => makeQueryBuilder([]));
    const conn = makeConnection({ query });
    const adapter = new SalesforceCrmAdapter({
      authStrategy: { resolve: mock(async () => CREDS) },
      connectionFactory: () => conn,
      objectMapping: { opportunity: 'UseCase__c', account: 'Account', contact: 'Contact' },
    });
    await adapter.sync(CREDS, 'opportunity', {});
    const soql = (query.mock.calls as unknown as unknown[][])[0]?.[0] as string;
    expect(soql).toContain('FROM UseCase__c');
  });

  it('missing instanceUrl in credentials throws before hitting the wire', async () => {
    const adapter = new SalesforceCrmAdapter({
      authStrategy: { resolve: mock(async () => CREDS) },
      connectionFactory: () => makeConnection({}),
    });
    await expect(
      adapter.get({ accessToken: 'tok' } as CrmCredentials, 'opportunity', '006a'),
    ).rejects.toThrow(/missing instanceUrl/);
  });
});

describe('StubAuthStrategy', () => {
  it('returns credentials from env', async () => {
    const strategy = new StubAuthStrategy({
      env: {
        SALESFORCE_ACCESS_TOKEN: 'tok',
        SALESFORCE_INSTANCE_URL: 'https://ex.salesforce.com',
        SALESFORCE_API_VERSION: '58.0',
      },
    });
    const creds = await strategy.resolve('integration-1');
    expect(creds.accessToken).toBe('tok');
    expect(creds.instanceUrl).toBe('https://ex.salesforce.com');
    expect(creds.apiVersion).toBe('58.0');
  });

  it('throws when required env vars are missing', async () => {
    const strategy = new StubAuthStrategy({ env: {} });
    await expect(strategy.resolve('x')).rejects.toThrow(
      /SALESFORCE_ACCESS_TOKEN/,
    );
  });

  it('defaults apiVersion when not provided', async () => {
    const strategy = new StubAuthStrategy({
      env: {
        SALESFORCE_ACCESS_TOKEN: 'tok',
        SALESFORCE_INSTANCE_URL: 'https://ex.salesforce.com',
      },
    });
    const creds = await strategy.resolve('x');
    expect(creds.apiVersion).toBe('60.0');
  });
});
