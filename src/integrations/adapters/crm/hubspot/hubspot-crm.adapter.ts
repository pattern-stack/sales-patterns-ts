import {
	type HubSpotCompany,
	type HubSpotContact,
	type HubSpotDeal,
	HubSpotRestClient,
	type HubSpotRestClientOptions,
	type HubSpotSearchResult,
	wrapHubSpotError,
} from "@integrations/adapters/crm";
import type {
	CanonicalAssociation,
	CanonicalPipeline,
	CanonicalRecordType,
	CanonicalDealStage,
	CrmFieldDescriptor,
	CrmPicklistValues,
} from "@integrations/canonical/crm";
import type {
	BackfillFilters,
	BackfillOptions,
	CanonicalCrmRecord,
	CanonicalCrmRecordFor,
	CrmCredentials,
	CrmSyncConfig,
	IAuthStrategy,
	ICrmPort,
	ISyncCapabilities,
	SyncResult,
} from "@integrations/ports/crm.port";
import type {
	CrmAssociationType,
	CrmEntityType,
	CrmSyncCursor,
} from "@integrations/ports/crm-types";
import type { IFieldDefinitionReader } from "@integrations/ports/field-definition-reader.port";
import { suggestDealState } from "@integrations/canonical/crm/suggest-deal-state";
import {
	buildStageLookup,
	type HubSpotStageLookup,
	toCanonicalAccount,
	toCanonicalContact,
	toCanonicalOpportunity,
	toCanonicalOpportunityContactAssociations,
	toCrmFieldDescriptor,
} from "./hubspot-mapper";

type FetchLike = (
	input: string | URL | Request,
	init?: RequestInit,
) => Promise<Response>;

export interface HubSpotCrmAdapterOptions {
	authStrategy: IAuthStrategy;
	/**
	 * Injectable fetch for tests. Forwards straight through to
	 * HubSpotRestClient; production leaves it undefined so the client falls
	 * back to the platform fetch.
	 */
	fetch?: FetchLike;
	/**
	 * Custom-property projection. Without this, HubSpot returns only the
	 * default core properties. Caller tells us which customs to fetch.
	 * Keyed by entity type. Takes priority over fieldDefinitionReader.
	 */
	customProperties?: Partial<Record<CrmEntityType, readonly string[]>>;
	/**
	 * When provided, the adapter lazy-loads custom property keys for a
	 * given (userId, entityType) on first sync and caches the result.
	 * Used by production DI wiring; smoke scripts use customProperties
	 * directly instead.
	 */
	fieldDefinitionReader?: IFieldDefinitionReader;
}

/** Default HubSpot properties we always project alongside any custom ones. */
const HUBSPOT_CORE_PROPERTIES: Record<CrmEntityType, readonly string[]> = {
	opportunity: [
		"dealname",
		"dealstage",
		"pipeline",
		"amount",
		"closedate",
		"createdate",
		"hs_lastmodifieddate",
		"hubspot_owner_id",
	],
	account: [
		"name",
		"domain",
		"website",
		"industry",
		"hs_lastmodifieddate",
		"parent_company_id",
	],
	contact: [
		"firstname",
		"lastname",
		"email",
		"hs_lastmodifieddate",
		"associatedcompanyid",
	],
};

const SYNC_PAGE_SIZE = 100;
const HUBSPOT_BATCH_LIMIT = 100;

/**
 * Coerce a canonical `fields: Record<string, unknown>` bag into HubSpot's
 * `Record<string, string | number>` property shape.
 *
 * - Dates become ISO strings (HubSpot accepts ISO for datetime properties).
 * - Booleans become "true" / "false" (HubSpot convention).
 * - null / undefined become empty string, which clears the property on PATCH.
 * - Objects and arrays are JSON-stringified (callers should avoid passing
 *   these; HubSpot has no native complex property type).
 */
function coerceProperties(
	fields: Record<string, unknown>,
): Record<string, string | number> {
	const out: Record<string, string | number> = {};
	for (const [key, value] of Object.entries(fields)) {
		if (value === null || value === undefined) {
			out[key] = "";
		} else if (typeof value === "string" || typeof value === "number") {
			out[key] = value;
		} else if (typeof value === "boolean") {
			out[key] = value ? "true" : "false";
		} else if (value instanceof Date) {
			out[key] = value.toISOString();
		} else {
			out[key] = JSON.stringify(value);
		}
	}
	return out;
}

/**
 * HubSpot implementation of ICrmPort.
 *
 * Standalone by design (HS-4 epic guardrail #1): no base class extraction
 * until HS-9 findings. Every SFDC-ism that shows up here is noted inline
 * so the comparison in HS-9 is easy.
 *
 * Stateless per call: credentials come in, client is constructed fresh,
 * result goes out. Errors from the REST client are converted to typed
 * HubSpot errors so the sync workflow can distinguish session-expired /
 * rate-limit / hard failures.
 */
export class HubSpotCrmAdapter implements ICrmPort {
	readonly authStrategy: IAuthStrategy;
	readonly syncCapabilities: ISyncCapabilities = {
		inbound: ["polling"],
		outbound: ["single", "batch"],
	};
	private readonly fetchImpl?: FetchLike;
	private readonly customProperties: Partial<
		Record<CrmEntityType, readonly string[]>
	>;
	private readonly fieldDefinitionReader?: IFieldDefinitionReader;
	// Stage lookup cache: built lazily on first sync call that needs it.
	// Keyed by integration's access token so multi-tenant callers don't cross-pollute.
	private stageLookupCache = new Map<string, HubSpotStageLookup>();
	// Custom-props cache: keyed by "${userId}:${entityType}".
	private customPropsCache = new Map<string, readonly string[]>();

	constructor(opts: HubSpotCrmAdapterOptions) {
		this.authStrategy = opts.authStrategy;
		this.fetchImpl = opts.fetch;
		this.customProperties = opts.customProperties ?? {};
		this.fieldDefinitionReader = opts.fieldDefinitionReader;
	}

	// ── ICrmPort — inbound sync ───────────────────────────────────

	async sync<T extends CrmEntityType>(
		credentials: CrmCredentials,
		entityType: T,
		cursor: CrmSyncCursor,
		config: CrmSyncConfig = {},
	): Promise<SyncResult<CanonicalCrmRecordFor<T>, CrmSyncCursor>> {
		return this.withErrors(async () => {
			const client = this.client(credentials);
			const since = this.cursorToDate(cursor[entityType]);
			const limit = config.pageSize ?? SYNC_PAGE_SIZE;
			const properties = await this.resolveCustomProperties(
				config.userId,
				entityType,
			);
			const page = await this.searchPage(
				client,
				entityType,
				since,
				undefined,
				limit,
				properties,
			);
			// Opportunities need stage flags resolved. Load pipeline stages once
			// per credential and cache.
			const stageLookup =
				entityType === "opportunity"
					? await this.getStageLookup(credentials, client)
					: undefined;

			const records: CanonicalCrmRecord[] = [];
			let watermark = cursor[entityType] ?? null;
			for (const raw of page.results) {
				const canonical = this.canonicalizeSync(entityType, raw, stageLookup);
				records.push(canonical);
				const iso = canonical.lastModifiedAt.toISOString();
				if (!watermark || iso > watermark) watermark = iso;
			}
			return {
				records: records as CanonicalCrmRecordFor<T>[],
				cursor: { ...cursor, [entityType]: watermark ?? cursor[entityType] },
				hasMore: Boolean(page.paging?.next?.after),
			};
		});
	}

	async get<T extends CrmEntityType>(
		credentials: CrmCredentials,
		entityType: T,
		externalId: string,
	): Promise<CanonicalCrmRecordFor<T> | null> {
		return this.withErrors(async () => {
			const client = this.client(credentials);
			const properties = this.propertiesFor(entityType);
			switch (entityType) {
				case "opportunity": {
					const deal = await client.getDeal(externalId, [...properties]);
					const lookup = await this.getStageLookup(credentials, client);
					return toCanonicalOpportunity(
						deal,
						lookup,
					) as CanonicalCrmRecordFor<T>;
				}
				case "account": {
					const company = await client.getCompany(externalId, [...properties]);
					return toCanonicalAccount(company) as CanonicalCrmRecordFor<T>;
				}
				case "contact": {
					const contact = await client.getContact(externalId, [...properties]);
					return toCanonicalContact(contact) as CanonicalCrmRecordFor<T>;
				}
			}
			return null;
		});
	}

	async backfill<T extends CrmEntityType>(
		credentials: CrmCredentials,
		entityType: T,
		filters: BackfillFilters,
		options: BackfillOptions = {},
	): Promise<SyncResult<CanonicalCrmRecordFor<T>, CrmSyncCursor>> {
		return this.withErrors(async () => {
			const client = this.client(credentials);
			const limit = options.pageSize ?? SYNC_PAGE_SIZE;
			const properties = this.propertiesFor(entityType);

			// externalIds path: issue N get calls; simpler than /read batch for now.
			if (filters.externalIds?.length) {
				const stageLookup =
					entityType === "opportunity"
						? await this.getStageLookup(credentials, client)
						: undefined;
				const records: CanonicalCrmRecord[] = [];
				for (const id of filters.externalIds) {
					const rec = await this.getRaw(client, entityType, id, properties);
					if (rec)
						records.push(this.canonicalizeSync(entityType, rec, stageLookup));
				}
				return {
					records: records as CanonicalCrmRecordFor<T>[],
					cursor: {},
					hasMore: false,
				};
			}

			// modifiedSince (or full) path: one search page.
			const since = filters.modifiedSince ?? null;
			const page = await this.searchPage(
				client,
				entityType,
				since,
				undefined,
				limit,
				properties,
			);
			const stageLookup =
				entityType === "opportunity"
					? await this.getStageLookup(credentials, client)
					: undefined;
			const records = page.results.map((raw) =>
				this.canonicalizeSync(entityType, raw, stageLookup),
			);
			return {
				records: records as CanonicalCrmRecordFor<T>[],
				cursor: {},
				hasMore: Boolean(page.paging?.next?.after),
			};
		});
	}

	/**
	 * Opportunity↔Contact associations. HubSpot doesn't expose a
	 * "modified associations since X" endpoint — we walk deals in the
	 * cursor window and fetch each deal's contact associations. This is
	 * O(deals) API calls per sync; tolerable for the sandbox-sized
	 * portals but a paid-tier optimization later.
	 */
	async syncAssociations(
		credentials: CrmCredentials,
		associationType: CrmAssociationType,
		cursor: CrmSyncCursor,
	): Promise<SyncResult<CanonicalAssociation, CrmSyncCursor>> {
		if (associationType !== "opportunity_contact") {
			throw new Error(`Unsupported association type: ${associationType}`);
		}
		return this.withErrors(async () => {
			const client = this.client(credentials);
			const since = this.cursorToDate(cursor.opportunity_contact);
			const dealsPage = await client.syncDeals(
				since,
				undefined,
				SYNC_PAGE_SIZE,
				["hs_lastmodifieddate"],
			);
			const records: CanonicalAssociation[] = [];
			let watermark = cursor.opportunity_contact ?? null;
			for (const deal of dealsPage.results) {
				const page = await client.listAssociations("deal", deal.id, "contact");
				const junctions = toCanonicalOpportunityContactAssociations(
					deal.id,
					page.results,
				);
				records.push(...junctions);
				const iso =
					typeof deal.properties.hs_lastmodifieddate === "string"
						? deal.properties.hs_lastmodifieddate
						: null;
				if (iso && (!watermark || iso > watermark)) watermark = iso;
			}
			return {
				records,
				cursor: {
					...cursor,
					opportunity_contact: watermark ?? cursor.opportunity_contact,
				},
				hasMore: Boolean(dealsPage.paging?.next?.after),
			};
		});
	}

	// ── ICrmPort — outbound write ─────────────────────────────────

	async create(
		credentials: CrmCredentials,
		entityType: CrmEntityType,
		fields: Record<string, unknown>,
	): Promise<{ externalId: string }> {
		return this.withErrors(async () => {
			const client = this.client(credentials);
			const properties = coerceProperties(fields);
			switch (entityType) {
				case "opportunity": {
					const deal = await client.createDeal({ properties });
					return { externalId: deal.id };
				}
				case "account": {
					const company = await client.createCompany({ properties });
					return { externalId: company.id };
				}
				case "contact": {
					const contact = await client.createContact({ properties });
					return { externalId: contact.id };
				}
			}
		});
	}

	async update(
		credentials: CrmCredentials,
		entityType: CrmEntityType,
		externalId: string,
		fields: Record<string, unknown>,
	): Promise<void> {
		return this.withErrors(async () => {
			const client = this.client(credentials);
			const properties = coerceProperties(fields);
			switch (entityType) {
				case "opportunity":
					await client.updateDeal(externalId, properties);
					return;
				case "account":
					await client.updateCompany(externalId, properties);
					return;
				case "contact":
					await client.updateContact(externalId, properties);
					return;
			}
		});
	}

	/**
	 * Batch update via HubSpot's /batch/update endpoint. Caps at 100 inputs
	 * per request (HubSpot API limit) so we chunk.
	 */
	async updateMany(
		credentials: CrmCredentials,
		entityType: CrmEntityType,
		records: { externalId: string; fields: Record<string, unknown> }[],
	): Promise<void> {
		if (records.length === 0) return;
		return this.withErrors(async () => {
			const client = this.client(credentials);
			const objectType = this.objectTypeFor(entityType);
			const inputs = records.map((r) => ({
				id: r.externalId,
				properties: coerceProperties(r.fields),
			}));
			for (let i = 0; i < inputs.length; i += HUBSPOT_BATCH_LIMIT) {
				await client.batchUpdate(
					objectType,
					inputs.slice(i, i + HUBSPOT_BATCH_LIMIT),
				);
			}
		});
	}

	// ── ICrmPort — schema discovery ───────────────────────────────

	async describeEntity(
		credentials: CrmCredentials,
		entityType: CrmEntityType,
	): Promise<CrmFieldDescriptor[]> {
		return this.withErrors(async () => {
			const client = this.client(credentials);
			const objectType = this.objectTypeFor(entityType);
			const { results } = await client.listProperties(objectType);
			return results.map(toCrmFieldDescriptor);
		});
	}

	async describeStages(
		credentials: CrmCredentials,
		pipelineExternalId?: string,
	): Promise<CanonicalDealStage[]> {
		return this.withErrors(async () => {
			const client = this.client(credentials);
			const { results: pipelines } = await client.listPipelines("deals");
			const filtered = pipelineExternalId
				? pipelines.filter((p) => p.id === pipelineExternalId)
				: pipelines;
			const stages: CanonicalDealStage[] = [];
			for (const pipeline of filtered) {
				for (const stage of pipeline.stages) {
					const isClosed = stage.metadata.isClosed === "true";
					const probability =
						stage.metadata.probability != null
							? Number(stage.metadata.probability)
							: null;
					const isWon = isClosed && probability != null && probability >= 1;
					stages.push({
						externalId: stage.id,
						name: stage.label,
						dealState: suggestDealState(stage.label, isClosed, isWon),
						pipelineExternalId: pipeline.id,
						displayOrder: stage.displayOrder,
						isClosed,
						isWon,
						probability,
					});
				}
			}
			return stages;
		});
	}

	async describePipelines(
		credentials: CrmCredentials,
	): Promise<CanonicalPipeline[]> {
		return this.withErrors(async () => {
			const client = this.client(credentials);
			const { results } = await client.listPipelines("deals");
			return results.map((p, idx) => ({
				externalId: p.id,
				name: p.label,
				// HubSpot free tier: first pipeline by displayOrder is the default.
				// Also treat the literal id 'default' as default for SFDC parity.
				isDefault: p.id === "default" || p.displayOrder === 0 || idx === 0,
				displayOrder: p.displayOrder,
			}));
		});
	}

	// HubSpot has no record types concept — always return empty.
	async describeRecordTypes(
		_credentials: CrmCredentials,
		_entityType: CrmEntityType,
	): Promise<CanonicalRecordType[]> {
		return [];
	}

	async describePicklists(
		credentials: CrmCredentials,
		entityType: CrmEntityType,
		_recordTypeExternalId?: string,
	): Promise<CrmPicklistValues> {
		return this.withErrors(async () => {
			const client = this.client(credentials);
			const objectType = this.objectTypeFor(entityType);
			const { results } = await client.listProperties(objectType);
			const out: CrmPicklistValues = {};
			for (const prop of results) {
				if (prop.type !== "enumeration") continue;
				out[prop.name] = (prop.options ?? []).map((o) => ({
					value: o.value,
					label: o.label,
					isDefault: false,
					isActive: !o.hidden,
				}));
			}
			return out;
		});
	}

	// ── internals ─────────────────────────────────────────────────

	private objectTypeFor(
		entityType: CrmEntityType,
	): "deals" | "companies" | "contacts" {
		switch (entityType) {
			case "opportunity":
				return "deals";
			case "account":
				return "companies";
			case "contact":
				return "contacts";
		}
	}

	private client(credentials: CrmCredentials): HubSpotRestClient {
		const opts: HubSpotRestClientOptions = { credentials };
		if (this.fetchImpl) opts.fetch = this.fetchImpl;
		return new HubSpotRestClient(opts);
	}

	private async resolveCustomProperties(
		userId: string | undefined,
		entityType: CrmEntityType,
	): Promise<string[]> {
		const core = HUBSPOT_CORE_PROPERTIES[entityType];
		// Priority 1: explicit opts.customProperties (smoke path, tests)
		const explicit = this.customProperties[entityType];
		if (explicit) return Array.from(new Set([...core, ...explicit]));
		// Priority 2: lazy-load from reader when userId + reader both present
		if (this.fieldDefinitionReader && userId) {
			const cacheKey = `${userId}:${entityType}`;
			const cached = this.customPropsCache.get(cacheKey);
			if (cached) return Array.from(new Set([...core, ...cached]));
			const keys = await this.fieldDefinitionReader.listKeys(
				userId,
				entityType as "opportunity" | "account" | "contact",
			);
			this.customPropsCache.set(cacheKey, keys);
			return Array.from(new Set([...core, ...keys]));
		}
		return [...core];
	}

	private propertiesFor(entityType: CrmEntityType): string[] {
		const core = HUBSPOT_CORE_PROPERTIES[entityType];
		const custom = this.customProperties[entityType] ?? [];
		return Array.from(new Set([...core, ...custom]));
	}

	private searchPage<T extends CrmEntityType>(
		client: HubSpotRestClient,
		entityType: T,
		since: Date | null,
		after: string | undefined,
		limit: number,
		properties: string[],
	): Promise<
		HubSpotSearchResult<HubSpotDeal | HubSpotCompany | HubSpotContact>
	> {
		switch (entityType) {
			case "opportunity":
				return client.syncDeals(since, after, limit, properties);
			case "account":
				return client.syncCompanies(since, after, limit, properties) as Promise<
					HubSpotSearchResult<HubSpotDeal | HubSpotCompany | HubSpotContact>
				>;
			case "contact":
				return client.syncContacts(since, after, limit, properties) as Promise<
					HubSpotSearchResult<HubSpotDeal | HubSpotCompany | HubSpotContact>
				>;
		}
		throw new Error(`unknown entity type: ${entityType as string}`);
	}

	private async getRaw(
		client: HubSpotRestClient,
		entityType: CrmEntityType,
		id: string,
		properties: string[],
	): Promise<HubSpotDeal | HubSpotCompany | HubSpotContact | null> {
		switch (entityType) {
			case "opportunity":
				return client.getDeal(id, properties);
			case "account":
				return client.getCompany(id, properties);
			case "contact":
				return client.getContact(id, properties);
		}
	}

	private canonicalizeSync(
		entityType: CrmEntityType,
		raw: HubSpotDeal | HubSpotCompany | HubSpotContact,
		stageLookup: HubSpotStageLookup | undefined,
	): CanonicalCrmRecord {
		switch (entityType) {
			case "opportunity":
				return toCanonicalOpportunity(raw as HubSpotDeal, stageLookup);
			case "account":
				return toCanonicalAccount(raw as HubSpotCompany);
			case "contact":
				return toCanonicalContact(raw as HubSpotContact);
		}
	}

	private cursorToDate(value: string | undefined): Date | null {
		if (!value) return null;
		const d = new Date(value);
		return Number.isNaN(d.getTime()) ? null : d;
	}

	/**
	 * Stage lookup: pull the (pipeline, stages) describe once per credential,
	 * build the isClosed/isWon map the mapper consumes. Cached by access
	 * token so repeat syncs in the same process reuse it.
	 */
	private async getStageLookup(
		credentials: CrmCredentials,
		client: HubSpotRestClient,
	): Promise<HubSpotStageLookup> {
		const key = credentials.accessToken;
		const hit = this.stageLookupCache.get(key);
		if (hit) return hit;
		const pipelines = await client.listPipelines("deals");
		const allStages = pipelines.results.flatMap((p) => p.stages);
		const lookup = buildStageLookup(allStages);
		this.stageLookupCache.set(key, lookup);
		return lookup;
	}

	/**
	 * Single gate for every outbound HubSpot call. Converts `HubSpotApiError`
	 * into typed errors (`HubSpotSessionExpiredError` / `HubSpotRateLimitError`
	 * / `HubSpotApiException`) so callers can distinguish retry-worthy
	 * conditions without pattern-matching on status codes.
	 */
	private async withErrors<R>(op: () => Promise<R>): Promise<R> {
		try {
			return await op();
		} catch (e) {
			throw wrapHubSpotError(e);
		}
	}
}
