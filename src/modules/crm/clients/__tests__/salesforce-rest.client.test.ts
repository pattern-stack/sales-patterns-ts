import { describe, expect, it } from 'bun:test';
import type { FetchLike } from '../salesforce-types';
import {
  SalesforceApiException,
  SalesforceRestClient,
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
    if (!next) throw new Error(`no mock response for call #${i} to ${url}`);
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

describe('SalesforceRestClient', () => {
  it('walks queryMore across pages', async () => {
    const page1 = {
      totalSize: 3,
      done: false,
      nextRecordsUrl: '/services/data/v60.0/query/01g000-200',
      records: [{ Id: 'a' }, { Id: 'b' }],
    };
    const page2 = {
      totalSize: 3,
      done: true,
      records: [{ Id: 'c' }],
    };
    const { fetch, calls } = mockFetch([
      jsonResponse(page1),
      jsonResponse(page2),
    ]);
    const client = new SalesforceRestClient({ ...BASE_OPTS, fetch });

    const collected: Array<{ Id: string }[]> = [];
    for await (const batch of client.query<{ Id: string }>(
      'SELECT Id FROM Opportunity',
    )) {
      collected.push(batch);
    }

    expect(collected.flat().map((r) => r.Id)).toEqual(['a', 'b', 'c']);
    expect(calls[0]?.url).toContain('/services/data/v60.0/query?q=');
    expect(calls[0]?.url).toContain(encodeURIComponent('SELECT Id FROM Opportunity'));
    expect(calls[1]?.url).toBe(
      'https://example.my.salesforce.com/services/data/v60.0/query/01g000-200',
    );
    expect((calls[0]?.init.headers as Record<string, string>).Authorization).toBe(
      'Bearer tok_abc',
    );
  });

  it('throws SalesforceSessionExpiredError on 401 INVALID_SESSION_ID', async () => {
    const { fetch } = mockFetch([
      jsonResponse(
        [{ errorCode: 'INVALID_SESSION_ID', message: 'Session expired or invalid' }],
        401,
      ),
    ]);
    const client = new SalesforceRestClient({ ...BASE_OPTS, fetch });

    await expect(async () => {
      for await (const _batch of client.query('SELECT Id FROM Opportunity')) {
        // unreachable
      }
    }).toThrow(SalesforceSessionExpiredError);
  });

  it('throws SalesforceApiException on non-session 4xx', async () => {
    const { fetch } = mockFetch([
      jsonResponse(
        [{ errorCode: 'MALFORMED_QUERY', message: 'bad soql' }],
        400,
      ),
    ]);
    const client = new SalesforceRestClient({ ...BASE_OPTS, fetch });

    let caught: unknown;
    try {
      for await (const _batch of client.query('SELECT garbage FROM Opportunity')) {
        // unreachable
      }
    } catch (e) {
      caught = e;
    }
    expect(caught).toBeInstanceOf(SalesforceApiException);
    expect((caught as SalesforceApiException).status).toBe(400);
    expect((caught as SalesforceApiException).primaryErrorCode).toBe(
      'MALFORMED_QUERY',
    );
  });

  it('retrieve hits /sobjects/{Object}/{id}', async () => {
    const { fetch, calls } = mockFetch([
      jsonResponse({ Id: '006...', Name: 'Widget' }),
    ]);
    const client = new SalesforceRestClient({ ...BASE_OPTS, fetch });

    const record = await client.retrieve<{ Id: string; Name: string }>(
      'Opportunity',
      '006xx0000004C92',
      ['Id', 'Name'],
    );

    expect(record.Name).toBe('Widget');
    expect(calls[0]?.url).toBe(
      'https://example.my.salesforce.com/services/data/v60.0/sobjects/Opportunity/006xx0000004C92?fields=Id,Name',
    );
  });

  it('create returns id + success', async () => {
    const { fetch, calls } = mockFetch([
      jsonResponse({ id: '006xx', success: true, errors: [] }, 201),
    ]);
    const client = new SalesforceRestClient({ ...BASE_OPTS, fetch });

    const result = await client.create('Opportunity', { Name: 'New Deal' });
    expect(result).toEqual({ id: '006xx', success: true });
    expect(calls[0]?.init.method).toBe('POST');
    expect(calls[0]?.init.body).toBe('{"Name":"New Deal"}');
  });

  it('update sends PATCH and handles 204', async () => {
    const { fetch, calls } = mockFetch([
      new Response(null, { status: 204 }),
    ]);
    const client = new SalesforceRestClient({ ...BASE_OPTS, fetch });

    await client.update('Opportunity', '006xx', { Name: 'Renamed' });
    expect(calls[0]?.init.method).toBe('PATCH');
  });

  it('describe returns field + recordTypeInfos shape', async () => {
    const body = {
      name: 'Opportunity',
      label: 'Opportunity',
      labelPlural: 'Opportunities',
      custom: false,
      fields: [
        {
          name: 'StageName',
          label: 'Stage',
          type: 'picklist',
          custom: false,
          nillable: false,
          updateable: true,
          createable: true,
          picklistValues: [
            {
              value: 'Prospecting',
              label: 'Prospecting',
              active: true,
              defaultValue: true,
            },
          ],
          referenceTo: [],
        },
      ],
      recordTypeInfos: [
        {
          recordTypeId: '012xx',
          name: 'Default',
          developerName: 'Default',
          active: true,
          available: true,
          defaultRecordTypeMapping: true,
          master: false,
        },
      ],
    };
    const { fetch } = mockFetch([jsonResponse(body)]);
    const client = new SalesforceRestClient({ ...BASE_OPTS, fetch });

    const result = await client.describe('Opportunity');
    expect(result.fields).toHaveLength(1);
    expect(result.fields[0]?.name).toBe('StageName');
    expect(result.recordTypeInfos[0]?.name).toBe('Default');
  });

  it('applies Sforce-Query-Options batchSize header when provided', async () => {
    const { fetch, calls } = mockFetch([
      jsonResponse({ totalSize: 0, done: true, records: [] }),
    ]);
    const client = new SalesforceRestClient({ ...BASE_OPTS, fetch });

    for await (const _batch of client.query('SELECT Id FROM Account', {
      batchSize: 1000,
    })) {
      // drained
    }
    expect(
      (calls[0]?.init.headers as Record<string, string>)['Sforce-Query-Options'],
    ).toBe('batchSize=1000');
  });
});
