import { describe, expect, it } from 'bun:test';
import type { FetchLike } from '../salesforce-types';
import {
  type BulkJob,
  type BulkJobStatus,
  SalesforceBulkClient,
  SalesforceSessionExpiredError,
} from '../index';

interface MockCall {
  url: string;
  init: RequestInit;
}

function mockFetch(
  responses: Array<Response | ((url: string, init: RequestInit) => Response)>,
): { fetch: FetchLike; calls: MockCall[] } {
  const calls: MockCall[] = [];
  let i = 0;
  const fn: FetchLike = async (input, init) => {
    const url = typeof input === 'string' ? input : (input as Request).url;
    calls.push({ url, init: init ?? {} });
    const next = responses[i++];
    if (!next) throw new Error(`no mock response for call #${i}`);
    return typeof next === 'function' ? next(url, init ?? {}) : next;
  };
  return { fetch: fn, calls };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

const BASE_OPTS = {
  accessToken: 'tok_abc',
  instanceUrl: 'https://example.my.salesforce.com',
};

const jobStub: BulkJob = {
  id: '750xx',
  operation: 'upsert',
  object: 'Opportunity',
  createdById: '005xx',
  createdDate: '2026-04-18T00:00:00Z',
  systemModstamp: '2026-04-18T00:00:00Z',
  state: 'Open',
  concurrencyMode: 'Parallel',
  contentType: 'CSV',
  apiVersion: 60.0,
  contentUrl: '/services/data/v60.0/jobs/ingest/750xx/batches',
  lineEnding: 'LF',
  columnDelimiter: 'COMMA',
};

describe('SalesforceBulkClient', () => {
  it('creates a job with the expected payload', async () => {
    const { fetch, calls } = mockFetch([jsonResponse(jobStub, 201)]);
    const client = new SalesforceBulkClient({
      ...BASE_OPTS,
      fetch,
      sleep: async () => {},
    });

    const job = await client.createJob({
      object: 'Opportunity',
      operation: 'upsert',
      externalIdFieldName: 'Dealbrain_Id__c',
    });

    expect(job.id).toBe('750xx');
    const body = JSON.parse(calls[0]?.init.body as string);
    expect(body.object).toBe('Opportunity');
    expect(body.operation).toBe('upsert');
    expect(body.externalIdFieldName).toBe('Dealbrain_Id__c');
    expect(body.contentType).toBe('CSV');
    expect(calls[0]?.url).toBe(
      'https://example.my.salesforce.com/services/data/v60.0/jobs/ingest',
    );
  });

  it('uploadBatch sends PUT with text/csv', async () => {
    const { fetch, calls } = mockFetch([new Response(null, { status: 201 })]);
    const client = new SalesforceBulkClient({
      ...BASE_OPTS,
      fetch,
      sleep: async () => {},
    });

    await client.uploadBatch('750xx', 'Name\nWidget\n');
    expect(calls[0]?.init.method).toBe('PUT');
    expect(
      (calls[0]?.init.headers as Record<string, string>)['Content-Type'],
    ).toBe('text/csv');
    expect(calls[0]?.init.body).toBe('Name\nWidget\n');
  });

  it('closeJob PATCHes state=UploadComplete', async () => {
    const { fetch, calls } = mockFetch([new Response(null, { status: 200 })]);
    const client = new SalesforceBulkClient({
      ...BASE_OPTS,
      fetch,
      sleep: async () => {},
    });

    await client.closeJob('750xx');
    expect(calls[0]?.init.method).toBe('PATCH');
    expect(JSON.parse(calls[0]?.init.body as string)).toEqual({
      state: 'UploadComplete',
    });
  });

  it('pollUntilComplete walks InProgress → JobComplete', async () => {
    const inProgress: BulkJobStatus = {
      ...jobStub,
      state: 'InProgress',
      numberRecordsProcessed: 5,
      numberRecordsFailed: 0,
      retries: 0,
      totalProcessingTime: 0,
      apexProcessingTime: 0,
      apiActiveProcessingTime: 0,
    };
    const complete: BulkJobStatus = { ...inProgress, state: 'JobComplete' };
    const { fetch } = mockFetch([
      jsonResponse(inProgress),
      jsonResponse(inProgress),
      jsonResponse(complete),
    ]);
    const client = new SalesforceBulkClient({
      ...BASE_OPTS,
      fetch,
      pollIntervalMs: 1,
      sleep: async () => {},
    });

    const result = await client.pollUntilComplete('750xx');
    expect(result.successful).toBe(true);
    expect(result.job.state).toBe('JobComplete');
  });

  it('pollUntilComplete reports successful=false on Failed terminal state', async () => {
    const failed: BulkJobStatus = {
      ...jobStub,
      state: 'Failed',
      numberRecordsProcessed: 0,
      numberRecordsFailed: 5,
      retries: 0,
      totalProcessingTime: 0,
      apexProcessingTime: 0,
      apiActiveProcessingTime: 0,
    };
    const { fetch } = mockFetch([jsonResponse(failed)]);
    const client = new SalesforceBulkClient({
      ...BASE_OPTS,
      fetch,
      pollIntervalMs: 1,
      sleep: async () => {},
    });

    const result = await client.pollUntilComplete('750xx');
    expect(result.successful).toBe(false);
    expect(result.job.state).toBe('Failed');
  });

  it('pollUntilComplete throws when poll budget is exhausted', async () => {
    const inProgress: BulkJobStatus = {
      ...jobStub,
      state: 'InProgress',
      numberRecordsProcessed: 0,
      numberRecordsFailed: 0,
      retries: 0,
      totalProcessingTime: 0,
      apexProcessingTime: 0,
      apiActiveProcessingTime: 0,
    };
    const { fetch } = mockFetch(
      Array.from({ length: 3 }, () => jsonResponse(inProgress)),
    );
    const client = new SalesforceBulkClient({
      ...BASE_OPTS,
      fetch,
      pollIntervalMs: 1,
      maxPolls: 3,
      sleep: async () => {},
    });

    await expect(client.pollUntilComplete('750xx')).rejects.toThrow(
      /did not reach terminal state/,
    );
  });

  it('surfaces SalesforceSessionExpiredError on 401 INVALID_SESSION_ID', async () => {
    const { fetch } = mockFetch([
      jsonResponse(
        [{ errorCode: 'INVALID_SESSION_ID', message: 'expired' }],
        401,
      ),
    ]);
    const client = new SalesforceBulkClient({
      ...BASE_OPTS,
      fetch,
      sleep: async () => {},
    });

    await expect(
      client.createJob({ object: 'Opportunity', operation: 'insert' }),
    ).rejects.toThrow(SalesforceSessionExpiredError);
  });
});
