import type { CrmCredentials } from '../ports/crm.port';

type FetchLike = (input: string | URL | Request, init?: RequestInit) => Promise<Response>;

/**
 * Thin HubSpot REST wrapper.
 *
 * Mirrors the `SalesforceRestClient` shape: stateless-per-call, constructed
 * from resolved credentials, one method per API surface we actually use.
 * Covers just enough of HubSpot's CRM v3 API to prove Gate-1 (end-to-end
 * auth-plus-real-API-call) — it is intentionally not a complete client.
 *
 * The full HubSpot CRM adapter (ICrmPort implementation, Stack 3) will layer
 * additional methods on top when that spec is executed.
 */
export interface HubSpotPage<T> {
  results: T[];
  paging?: { next?: { after: string } };
}

export interface HubSpotDeal {
  id: string;
  properties: Record<string, unknown>;
  createdAt?: string;
  updatedAt?: string;
  archived?: boolean;
}

export interface HubSpotCompany {
  id: string;
  properties: Record<string, unknown>;
  createdAt?: string;
  updatedAt?: string;
  archived?: boolean;
}

export interface HubSpotContact {
  id: string;
  properties: Record<string, unknown>;
  createdAt?: string;
  updatedAt?: string;
  archived?: boolean;
}

export interface HubSpotTokenInfo {
  hub_id: number;
  hub_domain: string;
  user: string;
  user_id: number;
  token: string;
  app_id: number;
  scopes?: string[];
  expires_in: number;
}

export interface HubSpotRestClientOptions {
  credentials: CrmCredentials;
  /** Injectable fetch for tests. */
  fetch?: FetchLike;
}

export class HubSpotApiError extends Error {
  constructor(
    readonly status: number,
    readonly body: unknown,
    message: string,
  ) {
    super(message);
    this.name = 'HubSpotApiError';
  }
}

const BASE = 'https://api.hubapi.com';

/**
 * HubSpot REST client. Every call attaches `Authorization: Bearer {accessToken}`;
 * 401 responses surface as `HubSpotApiError` so the auth-retry wrapper can
 * decide whether to `resolve({ forceRefresh: true })` and retry.
 */
export class HubSpotRestClient {
  private readonly credentials: CrmCredentials;
  private readonly fetchImpl: FetchLike;

  constructor(opts: HubSpotRestClientOptions) {
    this.credentials = opts.credentials;
    this.fetchImpl = opts.fetch ?? fetch;
  }

  /** Self-identify the access token: returns hub_id, hub_domain, scopes, etc. */
  async tokenInfo(): Promise<HubSpotTokenInfo> {
    return this.request<HubSpotTokenInfo>(
      `/oauth/v1/access-tokens/${encodeURIComponent(this.credentials.accessToken)}`,
      { method: 'GET', skipAuth: true },
    );
  }

  async listDeals(
    limit = 10,
    after?: string,
    properties?: string[],
  ): Promise<HubSpotPage<HubSpotDeal>> {
    return this.listObjects('deals', limit, after, properties);
  }

  async listCompanies(
    limit = 10,
    after?: string,
    properties?: string[],
  ): Promise<HubSpotPage<HubSpotCompany>> {
    return this.listObjects('companies', limit, after, properties);
  }

  async listContacts(
    limit = 10,
    after?: string,
    properties?: string[],
  ): Promise<HubSpotPage<HubSpotContact>> {
    return this.listObjects('contacts', limit, after, properties);
  }

  private async listObjects<T>(
    objectType: 'deals' | 'companies' | 'contacts',
    limit: number,
    after: string | undefined,
    properties: string[] | undefined,
  ): Promise<HubSpotPage<T>> {
    const params = new URLSearchParams({ limit: String(limit) });
    if (after) params.set('after', after);
    if (properties?.length) params.set('properties', properties.join(','));
    const path = `/crm/v3/objects/${objectType}?${params.toString()}`;
    return this.request<HubSpotPage<T>>(path, { method: 'GET' });
  }

  private async request<T>(
    path: string,
    opts: { method: string; body?: string; skipAuth?: boolean },
  ): Promise<T> {
    const headers: Record<string, string> = {
      Accept: 'application/json',
    };
    if (!opts.skipAuth) {
      headers.Authorization = `Bearer ${this.credentials.accessToken}`;
    }
    if (opts.body) headers['Content-Type'] = 'application/json';

    const response = await this.fetchImpl(`${BASE}${path}`, {
      method: opts.method,
      headers,
      body: opts.body,
    });

    if (!response.ok) {
      const body = await safeJson(response);
      throw new HubSpotApiError(
        response.status,
        body,
        `HubSpot API error: ${response.status} ${response.statusText}`,
      );
    }
    return (await response.json()) as T;
  }
}

async function safeJson(response: Response): Promise<unknown> {
  try {
    return await response.clone().json();
  } catch {
    return null;
  }
}
