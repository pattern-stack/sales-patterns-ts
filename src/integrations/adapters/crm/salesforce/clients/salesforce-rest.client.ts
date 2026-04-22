import { Connection, type Record as SfRecord } from '@jsforce/jsforce-node';
import { wrapJsforceError } from './salesforce-errors';
import type {
  ConnectionFactory,
  DescribeGlobalResult,
  DescribeSObjectResult,
  SalesforceCredentials,
  SalesforceSaveResult,
} from './salesforce-types';

export interface SalesforceRestClientOptions {
  credentials: SalesforceCredentials;
  /** Defaults to a factory that calls `new Connection(creds)`. Tests inject fakes. */
  connectionFactory?: ConnectionFactory;
}

export interface QueryOptions {
  /** Use `queryAll` (includes soft-deleted + archived records). */
  includeDeleted?: boolean;
}

const defaultFactory: ConnectionFactory = (creds) =>
  new Connection({
    instanceUrl: creds.instanceUrl,
    accessToken: creds.accessToken,
    version: creds.apiVersion ?? '60.0',
  });

/**
 * Thin wrapper around jsforce `Connection` (ADR-10, Google pattern).
 *
 * Stateless per call: a fresh `Connection` is constructed each method via the
 * injected factory. jsforce manages HTTP pooling internally so we don't
 * maintain our own cache. Every method catches jsforce's native errors and
 * re-throws typed `SalesforceSessionExpiredError` / `SalesforceRateLimitError` /
 * `SalesforceApiException` so the adapter (B3) can distinguish refresh-worthy
 * from fatal failures.
 *
 * jsforce types do NOT leak outside this module — consumers see canonical shapes.
 */
export class SalesforceRestClient {
  private readonly credentials: SalesforceCredentials;
  private readonly makeConnection: ConnectionFactory;

  constructor(opts: SalesforceRestClientOptions) {
    this.credentials = opts.credentials;
    this.makeConnection = opts.connectionFactory ?? defaultFactory;
  }

  /** Fresh per call — jsforce `Connection` is cheap to construct. */
  private get connection(): Connection {
    return this.makeConnection(this.credentials);
  }

  /**
   * Execute a SOQL query, yielding pages. Walks `queryMore` transparently via
   * the `nextRecordsUrl` cursor so callers can `for await` the full result.
   */
  async *query<T extends SfRecord = SfRecord>(
    soql: string,
    options: QueryOptions = {},
  ): AsyncIterable<T[]> {
    const conn = this.connection;
    try {
      const queryBuilder = conn.query<T>(soql, { autoFetch: false });
      if (options.includeDeleted) queryBuilder.scanAll(true);
      let result = (await queryBuilder) as unknown as {
        done: boolean;
        nextRecordsUrl?: string;
        records: T[];
      };
      yield result.records;
      while (!result.done && result.nextRecordsUrl) {
        result = (await conn.queryMore<T>(result.nextRecordsUrl)) as unknown as typeof result;
        yield result.records;
      }
    } catch (e) {
      throw wrapJsforceError(e);
    }
  }


  async retrieve<T extends SfRecord = SfRecord>(
    objectName: string,
    id: string,
    fields?: string[],
  ): Promise<T | null> {
    try {
      const result = await this.connection
        .sobject(objectName)
        .retrieve(id, fields ? { fields } : undefined);
      return (result ?? null) as T | null;
    } catch (e) {
      throw wrapJsforceError(e);
    }
  }

  async create(
    objectName: string,
    fields: Record<string, unknown>,
  ): Promise<{ id: string; success: boolean }> {
    try {
      const result = (await this.connection
        .sobject(objectName)
        .create(fields as SfRecord)) as SalesforceSaveResult;
      return { id: result.id ?? '', success: result.success };
    } catch (e) {
      throw wrapJsforceError(e);
    }
  }

  async update(
    objectName: string,
    id: string,
    fields: Record<string, unknown>,
  ): Promise<void> {
    try {
      await this.connection
        .sobject(objectName)
        .update({ ...(fields as SfRecord), Id: id });
    } catch (e) {
      throw wrapJsforceError(e);
    }
  }

  async delete(objectName: string, id: string): Promise<void> {
    try {
      await this.connection.sobject(objectName).delete(id);
    } catch (e) {
      throw wrapJsforceError(e);
    }
  }

  async describe(objectName: string): Promise<DescribeSObjectResult> {
    try {
      return await this.connection.describe(objectName);
    } catch (e) {
      throw wrapJsforceError(e);
    }
  }

  async describeGlobal(): Promise<DescribeGlobalResult> {
    try {
      return await this.connection.describeGlobal();
    } catch (e) {
      throw wrapJsforceError(e);
    }
  }
}
