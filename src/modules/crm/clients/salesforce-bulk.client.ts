import {
  SalesforceApiException,
  SalesforceSessionExpiredError,
} from './salesforce-errors';
import type {
  FetchLike,
  BulkJob,
  BulkJobStatus,
  BulkOperation,
  BulkResult,
  SalesforceApiError,
} from './salesforce-types';

export interface SalesforceBulkClientOptions {
  accessToken: string;
  instanceUrl: string;
  apiVersion?: string;
  fetch?: FetchLike;
  /** Override polling interval (ms) for tests. Default 2000. */
  pollIntervalMs?: number;
  /** Maximum polls before giving up. Default 300 (10 min at 2s). */
  maxPolls?: number;
  /** Injectable sleep for tests. Defaults to setTimeout. */
  sleep?: (ms: number) => Promise<void>;
}

export interface CreateJobInput {
  object: string;
  operation: BulkOperation;
  /** Upsert target field — required when operation is 'upsert'. */
  externalIdFieldName?: string;
  lineEnding?: 'LF' | 'CRLF';
  columnDelimiter?: string;
}

const TERMINAL_STATES = new Set(['JobComplete', 'Aborted', 'Failed']);

/**
 * Thin Bulk API 2.0 client.
 *
 * Job lifecycle: createJob → uploadBatch (CSV) → closeJob (UploadComplete) →
 * pollUntilComplete. Each step is a single HTTP call; the caller orchestrates.
 * `pollUntilComplete` is a convenience that loops GET /jobs/ingest/{id} until
 * a terminal state.
 *
 * Session expiration is surfaced the same way as the REST client
 * (SalesforceSessionExpiredError). Auth refresh lives in the adapter.
 */
export class SalesforceBulkClient {
  private readonly accessToken: string;
  private readonly instanceUrl: string;
  private readonly apiVersion: string;
  private readonly fetchImpl: FetchLike;
  private readonly pollIntervalMs: number;
  private readonly maxPolls: number;
  private readonly sleep: (ms: number) => Promise<void>;

  constructor(opts: SalesforceBulkClientOptions) {
    this.accessToken = opts.accessToken;
    this.instanceUrl = opts.instanceUrl.replace(/\/$/, '');
    this.apiVersion = opts.apiVersion ?? 'v60.0';
    this.fetchImpl = opts.fetch ?? fetch;
    this.pollIntervalMs = opts.pollIntervalMs ?? 2000;
    this.maxPolls = opts.maxPolls ?? 300;
    this.sleep =
      opts.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  }

  private jobsUrl(): string {
    return `${this.instanceUrl}/services/data/${this.apiVersion}/jobs/ingest`;
  }

  async createJob(input: CreateJobInput): Promise<BulkJob> {
    return this.request<BulkJob>(this.jobsUrl(), {
      method: 'POST',
      headers: { ...this.jsonHeaders() },
      body: JSON.stringify({
        object: input.object,
        operation: input.operation,
        externalIdFieldName: input.externalIdFieldName,
        lineEnding: input.lineEnding ?? 'LF',
        columnDelimiter: input.columnDelimiter ?? 'COMMA',
        contentType: 'CSV',
      }),
    });
  }

  /**
   * Uploads the CSV payload to a job's `/batches` endpoint. SFDC requires
   * `text/csv` content type and the exact CSV schema declared when the job
   * was created.
   */
  async uploadBatch(jobId: string, csv: string): Promise<void> {
    await this.request<void>(`${this.jobsUrl()}/${jobId}/batches`, {
      method: 'PUT',
      headers: {
        ...this.baseHeaders(),
        'Content-Type': 'text/csv',
      },
      body: csv,
    });
  }

  /**
   * Signals SFDC that all batches are uploaded and the job can start processing.
   * Transitions state `Open` → `UploadComplete`.
   */
  async closeJob(jobId: string): Promise<void> {
    await this.request<void>(`${this.jobsUrl()}/${jobId}`, {
      method: 'PATCH',
      headers: this.jsonHeaders(),
      body: JSON.stringify({ state: 'UploadComplete' }),
    });
  }

  async getJob(jobId: string): Promise<BulkJobStatus> {
    return this.request<BulkJobStatus>(`${this.jobsUrl()}/${jobId}`, {
      method: 'GET',
      headers: this.baseHeaders(),
    });
  }

  /**
   * Polls the job until it reaches a terminal state (JobComplete / Aborted /
   * Failed). Returns the final status + a `successful` flag. Throws if the
   * poll budget (`maxPolls`) is exhausted.
   */
  async pollUntilComplete(jobId: string): Promise<BulkResult> {
    for (let i = 0; i < this.maxPolls; i++) {
      const job = await this.getJob(jobId);
      if (TERMINAL_STATES.has(job.state)) {
        return { job, successful: job.state === 'JobComplete' };
      }
      await this.sleep(this.pollIntervalMs);
    }
    throw new Error(
      `Bulk job ${jobId} did not reach terminal state within ${this.maxPolls} polls`,
    );
  }

  private baseHeaders(): Record<string, string> {
    return {
      Authorization: `Bearer ${this.accessToken}`,
      Accept: 'application/json',
    };
  }

  private jsonHeaders(): Record<string, string> {
    return { ...this.baseHeaders(), 'Content-Type': 'application/json' };
  }

  private async request<T>(url: string, init: RequestInit): Promise<T> {
    const response = await this.fetchImpl(url, init);

    if (response.status === 401) {
      const errors = await this.parseErrors(response);
      if (errors.some((e) => e.errorCode === 'INVALID_SESSION_ID')) {
        throw new SalesforceSessionExpiredError(
          errors[0]?.message ?? 'Salesforce session expired',
        );
      }
      throw new SalesforceApiException(
        `Salesforce Bulk request to ${url} failed with 401`,
        401,
        errors,
      );
    }

    if (!response.ok) {
      const errors = await this.parseErrors(response);
      throw new SalesforceApiException(
        `Salesforce Bulk ${init.method ?? 'GET'} ${url} failed with ${response.status}`,
        response.status,
        errors,
      );
    }

    if (response.status === 204 || response.headers.get('content-length') === '0') {
      return undefined as T;
    }

    const contentType = response.headers.get('content-type') ?? '';
    if (!contentType.includes('application/json')) {
      return undefined as T;
    }
    return (await response.json()) as T;
  }

  private async parseErrors(response: Response): Promise<SalesforceApiError[]> {
    try {
      const body = await response.clone().json();
      if (Array.isArray(body)) return body as SalesforceApiError[];
      if (body && typeof body === 'object') return [body as SalesforceApiError];
      return [];
    } catch {
      return [];
    }
  }
}
