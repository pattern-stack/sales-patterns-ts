import { Connection, type Record as SfRecord } from '@jsforce/jsforce-node';
import type { IngestOperation, JobInfoV2 } from '@jsforce/jsforce-node/lib/api/bulk2';
import { wrapJsforceError } from './salesforce-errors';
import type { ConnectionFactory, SalesforceCredentials } from './salesforce-types';

export interface SalesforceBulkClientOptions {
  credentials: SalesforceCredentials;
  connectionFactory?: ConnectionFactory;
  /** Default poll interval (ms) for long jobs. jsforce defaults 1000. */
  pollIntervalMs?: number;
  /** Default poll timeout (ms) before giving up. jsforce defaults 30000 — we default 600000 for real backfills. */
  pollTimeoutMs?: number;
}

export interface CreateJobInput {
  object: string;
  operation: IngestOperation;
  externalIdFieldName?: string;
}

export interface BulkResult {
  job: JobInfoV2;
  successful: boolean;
}

const defaultFactory: ConnectionFactory = (creds) =>
  new Connection({
    instanceUrl: creds.instanceUrl,
    accessToken: creds.accessToken,
    version: creds.apiVersion ?? '60.0',
  });

/**
 * Thin wrapper around jsforce's Bulk API 2.0 (`connection.bulk2`).
 *
 * Two idiomatic flows:
 * - `loadData(input, csvOrRecords)` — convenience that opens, uploads, closes,
 *   polls, and returns results. 90% of callers want this.
 * - `createJob(input)` / `uploadData` / `close` / `poll` — piecewise control
 *   for callers that need to stream large CSVs across batches.
 *
 * All jsforce errors are wrapped the same way as the REST client.
 */
export class SalesforceBulkClient {
  private readonly credentials: SalesforceCredentials;
  private readonly makeConnection: ConnectionFactory;
  private readonly pollInterval: number;
  private readonly pollTimeout: number;

  constructor(opts: SalesforceBulkClientOptions) {
    this.credentials = opts.credentials;
    this.makeConnection = opts.connectionFactory ?? defaultFactory;
    this.pollInterval = opts.pollIntervalMs ?? 2000;
    this.pollTimeout = opts.pollTimeoutMs ?? 600_000;
  }

  private get connection(): Connection {
    return this.makeConnection(this.credentials);
  }

  /**
   * Open a new ingest job. Returns the jsforce job handle so callers can
   * drive the lifecycle explicitly. Most callers should use `loadData`.
   */
  async createJob(input: CreateJobInput) {
    try {
      const job = this.connection.bulk2.createJob({
        object: input.object,
        operation: input.operation,
        externalIdFieldName: input.externalIdFieldName,
      });
      await job.open();
      return job;
    } catch (e) {
      throw wrapJsforceError(e);
    }
  }

  /**
   * Single-shot load: create job → upload CSV (or records) → close → poll →
   * return results. Polling uses this client's configured interval/timeout.
   */
  async loadData(
    input: CreateJobInput,
    data: string | SfRecord[],
  ): Promise<BulkResult> {
    try {
      const job = this.connection.bulk2.createJob({
        object: input.object,
        operation: input.operation,
        externalIdFieldName: input.externalIdFieldName,
      });
      await job.open();
      await job.uploadData(data);
      await job.close();
      await job.poll(this.pollInterval, this.pollTimeout);
      const info = await job.check();
      return { job: info, successful: info.state === 'JobComplete' };
    } catch (e) {
      throw wrapJsforceError(e);
    }
  }

  /**
   * Poll an existing job by id until it reaches a terminal state, returning
   * the final status + a success boolean.
   */
  async pollUntilComplete(jobId: string): Promise<BulkResult> {
    try {
      const job = this.connection.bulk2.job('ingest', { id: jobId });
      await job.poll(this.pollInterval, this.pollTimeout);
      const info = await job.check();
      return { job: info, successful: info.state === 'JobComplete' };
    } catch (e) {
      throw wrapJsforceError(e);
    }
  }

  /** Fetch current job status without polling. */
  async getJob(jobId: string): Promise<JobInfoV2> {
    try {
      const job = this.connection.bulk2.job('ingest', { id: jobId });
      return await job.check();
    } catch (e) {
      throw wrapJsforceError(e);
    }
  }
}
