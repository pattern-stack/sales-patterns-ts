import {
  SalesforceApiException,
  SalesforceSessionExpiredError,
} from './salesforce-errors';
import type {
  FetchLike,
  SalesforceApiError,
  SalesforceCreateResponse,
  SalesforceDescribeGlobalResponse,
  SalesforceDescribeResponse,
  SalesforceQueryResponse,
} from './salesforce-types';

export interface SalesforceRestClientOptions {
  accessToken: string;
  instanceUrl: string;
  /** Defaults to v60.0. Override for older orgs. */
  apiVersion?: string;
  /** Injectable for tests. Defaults to global fetch. */
  fetch?: FetchLike;
}

export interface QueryOptions {
  /** Sets Sforce-Query-Options batchSize header (200–2000). */
  batchSize?: number;
  /** Use /queryAll to include soft-deleted + archived records. */
  includeDeleted?: boolean;
}

/**
 * Thin REST/SOQL HTTP client for Salesforce.
 *
 * One class per API surface per spec Layer 3. Takes credentials at construction;
 * never refreshes. Throws `SalesforceSessionExpiredError` on 401 so the adapter
 * can handle token lifecycle upstream.
 *
 * Generics on `query` / `retrieve` are caller-declared — the client passes
 * through whatever SFDC returns. Type assertions are the caller's contract.
 */
export class SalesforceRestClient {
  private readonly accessToken: string;
  private readonly instanceUrl: string;
  private readonly apiVersion: string;
  private readonly fetchImpl: FetchLike;

  constructor(opts: SalesforceRestClientOptions) {
    this.accessToken = opts.accessToken;
    this.instanceUrl = opts.instanceUrl.replace(/\/$/, '');
    this.apiVersion = opts.apiVersion ?? 'v60.0';
    this.fetchImpl = opts.fetch ?? fetch;
  }

  private baseUrl(): string {
    return `${this.instanceUrl}/services/data/${this.apiVersion}`;
  }

  /**
   * Execute a SOQL query, yielding pages. Transparently walks `nextRecordsUrl`
   * via `/query/{id}-{offset}` so callers can `for await` the whole result.
   *
   * `batchSize` sets the `Sforce-Query-Options` header (200 default, 2000 max).
   */
  async *query<T = unknown>(
    soql: string,
    options: QueryOptions = {},
  ): AsyncIterable<T[]> {
    const { batchSize, includeDeleted } = options;
    const endpoint = includeDeleted ? 'queryAll' : 'query';
    const headers = this.headers();
    if (batchSize) {
      headers['Sforce-Query-Options'] = `batchSize=${batchSize}`;
    }

    const url = `${this.baseUrl()}/${endpoint}?q=${encodeURIComponent(soql)}`;
    let response = await this.request<SalesforceQueryResponse<T>>(url, {
      method: 'GET',
      headers,
    });

    yield response.records;

    while (!response.done && response.nextRecordsUrl) {
      const nextUrl = `${this.instanceUrl}${response.nextRecordsUrl}`;
      response = await this.request<SalesforceQueryResponse<T>>(nextUrl, {
        method: 'GET',
        headers,
      });
      yield response.records;
    }
  }

  async retrieve<T = unknown>(
    objectName: string,
    id: string,
    fields?: string[],
  ): Promise<T> {
    const fieldParam = fields?.length
      ? `?fields=${fields.map(encodeURIComponent).join(',')}`
      : '';
    const url = `${this.baseUrl()}/sobjects/${encodeURIComponent(objectName)}/${encodeURIComponent(id)}${fieldParam}`;
    return this.request<T>(url, { method: 'GET', headers: this.headers() });
  }

  async create(
    objectName: string,
    fields: Record<string, unknown>,
  ): Promise<{ id: string; success: boolean }> {
    const url = `${this.baseUrl()}/sobjects/${encodeURIComponent(objectName)}`;
    const result = await this.request<SalesforceCreateResponse>(url, {
      method: 'POST',
      headers: { ...this.headers(), 'Content-Type': 'application/json' },
      body: JSON.stringify(fields),
    });
    return { id: result.id, success: result.success };
  }

  async update(
    objectName: string,
    id: string,
    fields: Record<string, unknown>,
  ): Promise<void> {
    const url = `${this.baseUrl()}/sobjects/${encodeURIComponent(objectName)}/${encodeURIComponent(id)}`;
    await this.request<void>(url, {
      method: 'PATCH',
      headers: { ...this.headers(), 'Content-Type': 'application/json' },
      body: JSON.stringify(fields),
    });
  }

  async delete(objectName: string, id: string): Promise<void> {
    const url = `${this.baseUrl()}/sobjects/${encodeURIComponent(objectName)}/${encodeURIComponent(id)}`;
    await this.request<void>(url, { method: 'DELETE', headers: this.headers() });
  }

  async describe(objectName: string): Promise<SalesforceDescribeResponse> {
    const url = `${this.baseUrl()}/sobjects/${encodeURIComponent(objectName)}/describe`;
    return this.request<SalesforceDescribeResponse>(url, {
      method: 'GET',
      headers: this.headers(),
    });
  }

  async describeGlobal(): Promise<SalesforceDescribeGlobalResponse> {
    const url = `${this.baseUrl()}/sobjects`;
    return this.request<SalesforceDescribeGlobalResponse>(url, {
      method: 'GET',
      headers: this.headers(),
    });
  }

  private headers(): Record<string, string> {
    return {
      Authorization: `Bearer ${this.accessToken}`,
      Accept: 'application/json',
    };
  }

  /**
   * Single HTTP funnel — every method goes through here for consistent
   * 401/error handling. PATCH/DELETE 204s return `undefined as T`.
   */
  private async request<T>(url: string, init: RequestInit): Promise<T> {
    const response = await this.fetchImpl(url, init);

    if (response.status === 401) {
      await this.detectSessionExpired(response);
    }

    if (!response.ok) {
      const errors = await this.parseErrors(response);
      throw new SalesforceApiException(
        `Salesforce ${init.method ?? 'GET'} ${url} failed with ${response.status}`,
        response.status,
        errors,
      );
    }

    if (response.status === 204 || response.headers.get('content-length') === '0') {
      return undefined as T;
    }

    return (await response.json()) as T;
  }

  private async detectSessionExpired(response: Response): Promise<void> {
    const errors = await this.parseErrors(response);
    const invalidSession = errors.some((e) => e.errorCode === 'INVALID_SESSION_ID');
    if (invalidSession) {
      throw new SalesforceSessionExpiredError(
        errors[0]?.message ?? 'Salesforce session expired',
      );
    }
    throw new SalesforceApiException(
      `Salesforce request to ${response.url} failed with 401`,
      401,
      errors,
    );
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
