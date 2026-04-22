import { describe, expect, it, mock } from 'bun:test';
import type { Connection } from '@jsforce/jsforce-node';
import {
  SalesforceApiException,
  SalesforceRateLimitError,
  SalesforceRestClient,
  SalesforceSessionExpiredError,
} from '@integrations/adapters/crm';

/**
 * Build a partial Connection double that supports the methods the REST
 * client exercises. The client treats Connection as a black box; we only
 * stub what's called.
 */
function makeConnectionStub(
  parts: Partial<{
    query: ReturnType<typeof mock>;
    queryMore: ReturnType<typeof mock>;
    sobject: ReturnType<typeof mock>;
    describe: ReturnType<typeof mock>;
    describeGlobal: ReturnType<typeof mock>;
  }>,
): Connection {
  return parts as unknown as Connection;
}

/**
 * Build a query-builder-shaped object (thenable + scanAll chain).
 * jsforce's `connection.query()` returns an instance that's awaitable.
 */
function makeQueryBuilder(resolved: {
  done: boolean;
  nextRecordsUrl?: string;
  records: unknown[];
}) {
  const builder: {
    scanAll: (b: boolean) => typeof builder;
    then: (onFulfilled: (v: typeof resolved) => unknown) => Promise<unknown>;
  } = {
    scanAll: () => builder,
    then: (onFulfilled) => Promise.resolve(resolved).then(onFulfilled),
  };
  return builder;
}

const CREDS = {
  accessToken: 'tok',
  instanceUrl: 'https://example.my.salesforce.com',
};

describe('SalesforceRestClient', () => {
  it('walks queryMore across pages', async () => {
    const page1 = {
      done: false,
      nextRecordsUrl: '/services/data/v60.0/query/01g-200',
      records: [{ Id: 'a' }, { Id: 'b' }],
    };
    const page2 = { done: true, records: [{ Id: 'c' }] };
    const query = mock(() => makeQueryBuilder(page1));
    const queryMore = mock(async () => page2);
    const conn = makeConnectionStub({ query, queryMore });

    const client = new SalesforceRestClient({
      credentials: CREDS,
      connectionFactory: () => conn,
    });

    const collected: unknown[] = [];
    for await (const batch of client.query<{ Id: string }>(
      'SELECT Id FROM Opportunity',
    )) {
      collected.push(...batch);
    }
    expect(collected.map((r) => (r as { Id: string }).Id)).toEqual(['a', 'b', 'c']);
    expect(query).toHaveBeenCalledTimes(1);
    expect(queryMore).toHaveBeenCalledWith(page1.nextRecordsUrl);
  });

  it('enables scanAll when includeDeleted is set', async () => {
    const scanAll = mock(() => builder);
    const builder: {
      scanAll: typeof scanAll;
      then: (cb: (v: unknown) => unknown) => Promise<unknown>;
    } = {
      scanAll,
      then: (cb) =>
        Promise.resolve({ done: true, records: [{ Id: 'soft-deleted' }] }).then(cb),
    };
    const conn = makeConnectionStub({ query: mock(() => builder) });
    const client = new SalesforceRestClient({
      credentials: CREDS,
      connectionFactory: () => conn,
    });

    for await (const _b of client.query('SELECT Id FROM Opportunity', {
      includeDeleted: true,
    })) {
      // drained
    }
    expect(scanAll).toHaveBeenCalledWith(true);
  });

  it('wraps INVALID_SESSION_ID as SalesforceSessionExpiredError', async () => {
    const query = mock(() => {
      const e = new Error('Session expired or invalid') as Error & {
        errorCode?: string;
      };
      e.errorCode = 'INVALID_SESSION_ID';
      throw e;
    });
    const conn = makeConnectionStub({ query });
    const client = new SalesforceRestClient({
      credentials: CREDS,
      connectionFactory: () => conn,
    });
    await expect(async () => {
      for await (const _b of client.query('SELECT Id FROM Opportunity')) {
        // unreachable
      }
    }).toThrow(SalesforceSessionExpiredError);
  });

  it('wraps INVALID_OAUTH_TOKEN as SalesforceSessionExpiredError', async () => {
    const retrieve = mock(async () => {
      const e = new Error('OAuth token invalid') as Error & { errorCode?: string };
      e.errorCode = 'INVALID_OAUTH_TOKEN';
      throw e;
    });
    const sobject = mock(() => ({ retrieve }));
    const conn = makeConnectionStub({ sobject });
    const client = new SalesforceRestClient({
      credentials: CREDS,
      connectionFactory: () => conn,
    });
    await expect(client.retrieve('Opportunity', '006xx')).rejects.toThrow(
      SalesforceSessionExpiredError,
    );
  });

  it('wraps REQUEST_LIMIT_EXCEEDED as SalesforceRateLimitError', async () => {
    const describe = mock(async () => {
      const e = new Error('API limit reached') as Error & { errorCode?: string };
      e.errorCode = 'REQUEST_LIMIT_EXCEEDED';
      throw e;
    });
    const conn = makeConnectionStub({ describe });
    const client = new SalesforceRestClient({
      credentials: CREDS,
      connectionFactory: () => conn,
    });
    await expect(client.describe('Opportunity')).rejects.toThrow(
      SalesforceRateLimitError,
    );
  });

  it('wraps unknown errors as SalesforceApiException preserving errorCode', async () => {
    const describeGlobal = mock(async () => {
      const e = new Error('Bad request') as Error & { errorCode?: string };
      e.errorCode = 'MALFORMED_QUERY';
      throw e;
    });
    const conn = makeConnectionStub({ describeGlobal });
    const client = new SalesforceRestClient({
      credentials: CREDS,
      connectionFactory: () => conn,
    });
    let caught: unknown;
    try {
      await client.describeGlobal();
    } catch (e) {
      caught = e;
    }
    expect(caught).toBeInstanceOf(SalesforceApiException);
    expect((caught as SalesforceApiException).errorCode).toBe('MALFORMED_QUERY');
  });

  it('retrieve returns null when jsforce returns nullish', async () => {
    const retrieve = mock(async () => undefined);
    const sobject = mock(() => ({ retrieve }));
    const conn = makeConnectionStub({ sobject });
    const client = new SalesforceRestClient({
      credentials: CREDS,
      connectionFactory: () => conn,
    });
    const result = await client.retrieve('Opportunity', '006xx');
    expect(result).toBeNull();
  });

  it('retrieve passes fields option through', async () => {
    const retrieve = mock(async () => ({ Id: 'x', Name: 'Widget' }));
    const sobject = mock(() => ({ retrieve }));
    const conn = makeConnectionStub({ sobject });
    const client = new SalesforceRestClient({
      credentials: CREDS,
      connectionFactory: () => conn,
    });
    await client.retrieve('Opportunity', '006xx', ['Id', 'Name']);
    expect(retrieve).toHaveBeenCalledWith('006xx', { fields: ['Id', 'Name'] });
  });

  it('create returns {id, success}', async () => {
    const create = mock(async () => ({ id: '006new', success: true, errors: [] }));
    const sobject = mock(() => ({ create }));
    const conn = makeConnectionStub({ sobject });
    const client = new SalesforceRestClient({
      credentials: CREDS,
      connectionFactory: () => conn,
    });
    const result = await client.create('Opportunity', { Name: 'New' });
    expect(result).toEqual({ id: '006new', success: true });
    expect(create).toHaveBeenCalledWith({ Name: 'New' });
  });

  it('update merges Id into payload', async () => {
    const update = mock(async () => ({ id: '006xx', success: true, errors: [] }));
    const sobject = mock(() => ({ update }));
    const conn = makeConnectionStub({ sobject });
    const client = new SalesforceRestClient({
      credentials: CREDS,
      connectionFactory: () => conn,
    });
    await client.update('Opportunity', '006xx', { Name: 'Renamed' });
    expect(update).toHaveBeenCalledWith({ Name: 'Renamed', Id: '006xx' });
  });

  it('delete forwards the id', async () => {
    const del = mock(async () => ({ id: '006xx', success: true, errors: [] }));
    const sobject = mock(() => ({ delete: del }));
    const conn = makeConnectionStub({ sobject });
    const client = new SalesforceRestClient({
      credentials: CREDS,
      connectionFactory: () => conn,
    });
    await client.delete('Opportunity', '006xx');
    expect(del).toHaveBeenCalledWith('006xx');
  });

  it('describe delegates to connection.describe', async () => {
    const body = { name: 'Opportunity', fields: [] };
    const describe = mock(async () => body);
    const conn = makeConnectionStub({ describe });
    const client = new SalesforceRestClient({
      credentials: CREDS,
      connectionFactory: () => conn,
    });
    const result = await client.describe('Opportunity');
    expect(result).toBe(body as unknown as typeof result);
    expect(describe).toHaveBeenCalledWith('Opportunity');
  });
});
