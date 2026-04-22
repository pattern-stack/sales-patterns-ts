import { describe, expect, it, mock } from 'bun:test';
import type { Connection } from '@jsforce/jsforce-node';
import {
  SalesforceBulkClient,
  SalesforceSessionExpiredError,
} from '@integrations/adapters/crm';

function makeIngestJob(parts: {
  open?: ReturnType<typeof mock>;
  uploadData?: ReturnType<typeof mock>;
  close?: ReturnType<typeof mock>;
  poll?: ReturnType<typeof mock>;
  check?: ReturnType<typeof mock>;
}) {
  return {
    open: parts.open ?? mock(async () => ({ id: '750xx' })),
    uploadData: parts.uploadData ?? mock(async () => undefined),
    close: parts.close ?? mock(async () => undefined),
    poll: parts.poll ?? mock(async () => undefined),
    check:
      parts.check ??
      mock(async () => ({ id: '750xx', state: 'JobComplete' })),
  };
}

function makeConnectionStub(bulk2Parts: {
  createJob?: ReturnType<typeof mock>;
  job?: ReturnType<typeof mock>;
}): Connection {
  return {
    bulk2: {
      createJob:
        bulk2Parts.createJob ?? mock(() => makeIngestJob({})),
      job: bulk2Parts.job ?? mock(() => makeIngestJob({})),
    },
  } as unknown as Connection;
}

const CREDS = {
  accessToken: 'tok',
  instanceUrl: 'https://example.my.salesforce.com',
};

describe('SalesforceBulkClient', () => {
  it('loadData runs the full lifecycle and reports success', async () => {
    const ingestJob = makeIngestJob({
      check: mock(async () => ({
        id: '750xx',
        object: 'Opportunity',
        state: 'JobComplete',
      })),
    });
    const createJob = mock(() => ingestJob);
    const conn = makeConnectionStub({ createJob });
    const client = new SalesforceBulkClient({
      credentials: CREDS,
      connectionFactory: () => conn,
      pollIntervalMs: 1,
      pollTimeoutMs: 100,
    });

    const result = await client.loadData(
      { object: 'Opportunity', operation: 'upsert', externalIdFieldName: 'X__c' },
      'Name\nWidget\n',
    );

    expect(createJob).toHaveBeenCalledWith({
      object: 'Opportunity',
      operation: 'upsert',
      externalIdFieldName: 'X__c',
    });
    expect(ingestJob.open).toHaveBeenCalledTimes(1);
    expect(ingestJob.uploadData).toHaveBeenCalledWith('Name\nWidget\n');
    expect(ingestJob.close).toHaveBeenCalledTimes(1);
    expect(ingestJob.poll).toHaveBeenCalledWith(1, 100);
    expect(result.successful).toBe(true);
    expect(result.job.state).toBe('JobComplete');
  });

  it('loadData reports successful=false on Failed state', async () => {
    const ingestJob = makeIngestJob({
      check: mock(async () => ({ id: '750xx', state: 'Failed' })),
    });
    const conn = makeConnectionStub({ createJob: mock(() => ingestJob) });
    const client = new SalesforceBulkClient({
      credentials: CREDS,
      connectionFactory: () => conn,
      pollIntervalMs: 1,
    });
    const result = await client.loadData(
      { object: 'Opportunity', operation: 'insert' },
      'Name\n',
    );
    expect(result.successful).toBe(false);
    expect(result.job.state).toBe('Failed');
  });

  it('createJob opens the job and returns the handle', async () => {
    const ingestJob = makeIngestJob({});
    const createJob = mock(() => ingestJob);
    const conn = makeConnectionStub({ createJob });
    const client = new SalesforceBulkClient({
      credentials: CREDS,
      connectionFactory: () => conn,
    });
    const handle = await client.createJob({
      object: 'Account',
      operation: 'update',
    });
    expect(handle).toBe(ingestJob as unknown as typeof handle);
    expect(ingestJob.open).toHaveBeenCalledTimes(1);
  });

  it('pollUntilComplete polls an existing job id', async () => {
    const ingestJob = makeIngestJob({
      check: mock(async () => ({ id: '750xx', state: 'JobComplete' })),
    });
    const job = mock(() => ingestJob);
    const conn = makeConnectionStub({ job });
    const client = new SalesforceBulkClient({
      credentials: CREDS,
      connectionFactory: () => conn,
      pollIntervalMs: 1,
      pollTimeoutMs: 50,
    });
    const result = await client.pollUntilComplete('750xx');
    expect(job).toHaveBeenCalledWith('ingest', { id: '750xx' });
    expect(ingestJob.poll).toHaveBeenCalledWith(1, 50);
    expect(result.successful).toBe(true);
  });

  it('getJob returns job info without polling', async () => {
    const ingestJob = makeIngestJob({
      check: mock(async () => ({ id: '750xx', state: 'InProgress' })),
    });
    const conn = makeConnectionStub({ job: mock(() => ingestJob) });
    const client = new SalesforceBulkClient({
      credentials: CREDS,
      connectionFactory: () => conn,
    });
    const info = await client.getJob('750xx');
    expect(info.state).toBe('InProgress');
    expect(ingestJob.poll).not.toHaveBeenCalled();
  });

  it('wraps INVALID_SESSION_ID into SalesforceSessionExpiredError', async () => {
    const createJob = mock(() => {
      const e = new Error('session gone') as Error & { errorCode?: string };
      e.errorCode = 'INVALID_SESSION_ID';
      throw e;
    });
    const conn = makeConnectionStub({ createJob });
    const client = new SalesforceBulkClient({
      credentials: CREDS,
      connectionFactory: () => conn,
    });
    await expect(
      client.createJob({ object: 'Opportunity', operation: 'insert' }),
    ).rejects.toThrow(SalesforceSessionExpiredError);
  });
});
