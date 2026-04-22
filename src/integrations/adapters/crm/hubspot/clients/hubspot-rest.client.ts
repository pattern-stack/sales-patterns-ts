import type { CrmCredentials } from "@integrations/ports/crm.port";

type FetchLike = (
	input: string | URL | Request,
	init?: RequestInit,
) => Promise<Response>;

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

// ────────────────────────────────────────────────────────────────
// Pipelines + stages
// ────────────────────────────────────────────────────────────────

export interface HubSpotPipelineStage {
	id: string;
	label: string;
	displayOrder: number;
	metadata: { isClosed?: string; probability?: string };
}

export interface HubSpotPipeline {
	id: string;
	label: string;
	displayOrder: number;
	stages: HubSpotPipelineStage[];
}

export interface CreatePipelineInput {
	label: string;
	displayOrder: number;
	stages: Array<{
		label: string;
		displayOrder: number;
		metadata: { isClosed?: boolean; probability?: number };
	}>;
}

// ────────────────────────────────────────────────────────────────
// Custom properties
// ────────────────────────────────────────────────────────────────

export interface HubSpotPropertyOption {
	label: string;
	value: string;
	displayOrder: number;
	hidden?: boolean;
}

export interface HubSpotProperty {
	name: string;
	label: string;
	type: string;
	fieldType: string;
	groupName: string;
	description?: string;
	/** Present when type === 'enumeration'. */
	options?: HubSpotPropertyOption[];
}

export interface CreatePropertyInput {
	name: string;
	label: string;
	type: string;
	fieldType: string;
	groupName: string;
	description?: string;
	options?: Array<{ label: string; value: string; displayOrder: number }>;
}

// ────────────────────────────────────────────────────────────────
// Create + search inputs
// ────────────────────────────────────────────────────────────────

export interface CreateInput {
	properties: Record<string, string | number>;
}

export interface HubSpotSearchResult<T> {
	total: number;
	results: T[];
	paging?: { next?: { after: string } };
}

/** /crm/v4 associations list response shape. */
export interface HubSpotAssociationRef {
	toObjectId: string;
	associationTypes: Array<{
		category: "HUBSPOT_DEFINED" | "USER_DEFINED" | "INTEGRATOR_DEFINED";
		typeId: number;
		label: string | null;
	}>;
}

export interface HubSpotAssociationPage {
	results: HubSpotAssociationRef[];
	paging?: { next?: { after: string; link?: string } };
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
		this.name = "HubSpotApiError";
	}
}

const BASE = "https://api.hubapi.com";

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
			{ method: "GET", skipAuth: true },
		);
	}

	async listDeals(
		limit = 10,
		after?: string,
		properties?: string[],
	): Promise<HubSpotPage<HubSpotDeal>> {
		return this.listObjects("deals", limit, after, properties);
	}

	async listCompanies(
		limit = 10,
		after?: string,
		properties?: string[],
	): Promise<HubSpotPage<HubSpotCompany>> {
		return this.listObjects("companies", limit, after, properties);
	}

	async listContacts(
		limit = 10,
		after?: string,
		properties?: string[],
	): Promise<HubSpotPage<HubSpotContact>> {
		return this.listObjects("contacts", limit, after, properties);
	}

	private async listObjects<T>(
		objectType: "deals" | "companies" | "contacts",
		limit: number,
		after: string | undefined,
		properties: string[] | undefined,
	): Promise<HubSpotPage<T>> {
		const params = new URLSearchParams({ limit: String(limit) });
		if (after) params.set("after", after);
		if (properties?.length) params.set("properties", properties.join(","));
		const path = `/crm/v3/objects/${objectType}?${params.toString()}`;
		return this.request<HubSpotPage<T>>(path, { method: "GET" });
	}

	// ── Pipelines ──────────────────────────────────────────────────

	async listPipelines(
		objectType: "deals" | "tickets" = "deals",
	): Promise<{ results: HubSpotPipeline[] }> {
		return this.request<{ results: HubSpotPipeline[] }>(
			`/crm/v3/pipelines/${objectType}`,
			{ method: "GET" },
		);
	}

	async createPipeline(
		objectType: "deals",
		input: CreatePipelineInput,
	): Promise<HubSpotPipeline> {
		return this.request<HubSpotPipeline>(`/crm/v3/pipelines/${objectType}`, {
			method: "POST",
			body: JSON.stringify(input),
		});
	}

	// ── Custom properties ──────────────────────────────────────────

	async listProperties(
		objectType: "deals" | "companies" | "contacts",
	): Promise<{ results: HubSpotProperty[] }> {
		return this.request<{ results: HubSpotProperty[] }>(
			`/crm/v3/properties/${objectType}`,
			{ method: "GET" },
		);
	}

	async createProperty(
		objectType: "deals" | "companies" | "contacts",
		input: CreatePropertyInput,
	): Promise<HubSpotProperty> {
		return this.request<HubSpotProperty>(`/crm/v3/properties/${objectType}`, {
			method: "POST",
			body: JSON.stringify(input),
		});
	}

	// ── Object creation ────────────────────────────────────────────

	async createCompany(input: CreateInput): Promise<HubSpotCompany> {
		return this.request<HubSpotCompany>("/crm/v3/objects/companies", {
			method: "POST",
			body: JSON.stringify(input),
		});
	}

	async createContact(input: CreateInput): Promise<HubSpotContact> {
		return this.request<HubSpotContact>("/crm/v3/objects/contacts", {
			method: "POST",
			body: JSON.stringify(input),
		});
	}

	async createDeal(input: CreateInput): Promise<HubSpotDeal> {
		return this.request<HubSpotDeal>("/crm/v3/objects/deals", {
			method: "POST",
			body: JSON.stringify(input),
		});
	}

	async updateCompany(
		id: string,
		properties: Record<string, string | number>,
	): Promise<HubSpotCompany> {
		return this.request<HubSpotCompany>(`/crm/v3/objects/companies/${id}`, {
			method: "PATCH",
			body: JSON.stringify({ properties }),
		});
	}

	async updateContact(
		id: string,
		properties: Record<string, string | number>,
	): Promise<HubSpotContact> {
		return this.request<HubSpotContact>(`/crm/v3/objects/contacts/${id}`, {
			method: "PATCH",
			body: JSON.stringify({ properties }),
		});
	}

	async updateDeal(
		id: string,
		properties: Record<string, string | number>,
	): Promise<HubSpotDeal> {
		return this.request<HubSpotDeal>(`/crm/v3/objects/deals/${id}`, {
			method: "PATCH",
			body: JSON.stringify({ properties }),
		});
	}

	/**
	 * Batch update via /crm/v3/objects/{type}/batch/update. HubSpot caps each
	 * batch at 100 inputs — caller is responsible for chunking beyond that.
	 */
	async batchUpdate(
		objectType: "deals" | "companies" | "contacts",
		inputs: { id: string; properties: Record<string, string | number> }[],
	): Promise<void> {
		if (inputs.length === 0) return;
		await this.request<unknown>(
			`/crm/v3/objects/${objectType}/batch/update`,
			{
				method: "POST",
				body: JSON.stringify({ inputs }),
			},
		);
	}

	// ── Search by unique key (idempotency) ─────────────────────────

	async searchCompaniesByDomain(
		domain: string,
	): Promise<HubSpotSearchResult<HubSpotCompany>> {
		return this.request<HubSpotSearchResult<HubSpotCompany>>(
			"/crm/v3/objects/companies/search",
			{
				method: "POST",
				body: JSON.stringify({
					filterGroups: [
						{
							filters: [
								{ propertyName: "domain", operator: "EQ", value: domain },
							],
						},
					],
					limit: 1,
					properties: ["name", "domain", "industry"],
				}),
			},
		);
	}

	async searchContactsByEmail(
		email: string,
	): Promise<HubSpotSearchResult<HubSpotContact>> {
		return this.request<HubSpotSearchResult<HubSpotContact>>(
			"/crm/v3/objects/contacts/search",
			{
				method: "POST",
				body: JSON.stringify({
					filterGroups: [
						{
							filters: [
								{ propertyName: "email", operator: "EQ", value: email },
							],
						},
					],
					limit: 1,
					properties: ["email", "firstname", "lastname"],
				}),
			},
		);
	}

	async searchDealsByName(
		name: string,
	): Promise<HubSpotSearchResult<HubSpotDeal>> {
		return this.request<HubSpotSearchResult<HubSpotDeal>>(
			"/crm/v3/objects/deals/search",
			{
				method: "POST",
				body: JSON.stringify({
					filterGroups: [
						{
							filters: [
								{ propertyName: "dealname", operator: "EQ", value: name },
							],
						},
					],
					limit: 1,
					properties: ["dealname", "dealstage", "pipeline"],
				}),
			},
		);
	}

	// ── Associations ────────────────────────────────────────────────

	async associate(
		fromObjectType: "deal",
		fromId: string,
		toObjectType: "contact" | "company",
		toId: string,
		associationTypeId: number,
	): Promise<void> {
		await this.request<unknown>(
			`/crm/v4/objects/${fromObjectType}/${fromId}/associations/${toObjectType}/${toId}`,
			{
				method: "PUT",
				body: JSON.stringify([
					{ associationCategory: "HUBSPOT_DEFINED", associationTypeId },
				]),
			},
		);
	}

	// ── Sync-read (Search API with modstamp filter + cursor) ───────
	//
	// These methods drive SyncCrmEntitiesUseCase. They always hit `/search`
	// because the default list endpoint does NOT support filter pushdown on
	// hs_lastmodifieddate. Rate limit on /search is 4 req/s; callers should
	// layer backoff on 429 (not this client's concern yet — happens at the
	// adapter / withAuthRetry boundary).

	/**
	 * Paginate deals modified since the given cursor, sorted ASC by
	 * hs_lastmodifieddate. `since=null` means full backfill (no modstamp filter).
	 */
	async syncDeals(
		since: Date | null,
		after?: string,
		limit = 100,
		properties?: string[],
	): Promise<HubSpotSearchResult<HubSpotDeal>> {
		return this.searchForSync<HubSpotDeal>(
			"deals",
			since,
			after,
			limit,
			properties,
		);
	}

	async syncCompanies(
		since: Date | null,
		after?: string,
		limit = 100,
		properties?: string[],
	): Promise<HubSpotSearchResult<HubSpotCompany>> {
		return this.searchForSync<HubSpotCompany>(
			"companies",
			since,
			after,
			limit,
			properties,
		);
	}

	async syncContacts(
		since: Date | null,
		after?: string,
		limit = 100,
		properties?: string[],
	): Promise<HubSpotSearchResult<HubSpotContact>> {
		return this.searchForSync<HubSpotContact>(
			"contacts",
			since,
			after,
			limit,
			properties,
		);
	}

	private async searchForSync<T>(
		objectType: "deals" | "companies" | "contacts",
		since: Date | null,
		after: string | undefined,
		limit: number,
		properties: string[] | undefined,
	): Promise<HubSpotSearchResult<T>> {
		const body: Record<string, unknown> = {
			limit,
			sorts: [
				{
					propertyName: "hs_lastmodifieddate",
					direction: "ASCENDING",
				},
			],
		};
		if (since) {
			body.filterGroups = [
				{
					filters: [
						{
							propertyName: "hs_lastmodifieddate",
							operator: "GTE",
							// HubSpot Search accepts epoch millis for date filters.
							value: String(since.getTime()),
						},
					],
				},
			];
		}
		if (after) body.after = after;
		if (properties?.length) body.properties = properties;
		return this.request<HubSpotSearchResult<T>>(
			`/crm/v3/objects/${objectType}/search`,
			{ method: "POST", body: JSON.stringify(body) },
		);
	}

	// ── Single-record retrieve with explicit property projection ───

	async getDeal(id: string, properties?: string[]): Promise<HubSpotDeal> {
		return this.getObject<HubSpotDeal>("deals", id, properties);
	}

	async getCompany(id: string, properties?: string[]): Promise<HubSpotCompany> {
		return this.getObject<HubSpotCompany>("companies", id, properties);
	}

	async getContact(id: string, properties?: string[]): Promise<HubSpotContact> {
		return this.getObject<HubSpotContact>("contacts", id, properties);
	}

	private async getObject<T>(
		objectType: "deals" | "companies" | "contacts",
		id: string,
		properties: string[] | undefined,
	): Promise<T> {
		const params = new URLSearchParams();
		if (properties?.length) params.set("properties", properties.join(","));
		const qs = params.toString();
		const path = `/crm/v3/objects/${objectType}/${encodeURIComponent(id)}${qs ? `?${qs}` : ""}`;
		return this.request<T>(path, { method: "GET" });
	}

	// ── Associations ────────────────────────────────────────────────

	/**
	 * List associations from one object to another object type.
	 * Uses /crm/v4 to surface association labels (typeId + label).
	 */
	async listAssociations(
		fromObjectType: "deal" | "company" | "contact",
		fromId: string,
		toObjectType: "deal" | "company" | "contact",
		after?: string,
		limit = 500,
	): Promise<HubSpotAssociationPage> {
		const params = new URLSearchParams({ limit: String(limit) });
		if (after) params.set("after", after);
		const path = `/crm/v4/objects/${fromObjectType}/${encodeURIComponent(fromId)}/associations/${toObjectType}?${params.toString()}`;
		return this.request<HubSpotAssociationPage>(path, { method: "GET" });
	}

	private async request<T>(
		path: string,
		opts: { method: string; body?: string; skipAuth?: boolean },
	): Promise<T> {
		const headers: Record<string, string> = {
			Accept: "application/json",
		};
		if (!opts.skipAuth) {
			headers.Authorization = `Bearer ${this.credentials.accessToken}`;
		}
		if (opts.body) headers["Content-Type"] = "application/json";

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
