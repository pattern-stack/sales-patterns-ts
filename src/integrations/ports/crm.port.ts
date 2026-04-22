import type {
	CanonicalAccount,
	CanonicalContact,
	CanonicalOpportunity,
} from "@integrations/canonical/crm";
import type { CanonicalAssociation } from '@integrations/canonical/crm/canonical-association';
import type {
	CanonicalRecordType,
	CanonicalStage,
	CrmFieldDescriptor,
	CrmPicklistValues,
} from '@integrations/canonical/crm/canonical-stage';
import type {
	CrmAssociationType,
	CrmEntityType,
	CrmSyncCursor,
} from "./crm-types";

/**
 * Resolved adapter credentials — opaque to the port. Auth strategy materializes
 * them (refreshing tokens if needed) before handing them to the adapter.
 *
 * Keeping this as a free-form bag until the B3 auth-client decision lands
 * (see spec Layer 3 open question: "Do we need auth clients too?").
 */
export interface CrmCredentials {
	accessToken: string;
	instanceUrl?: string;
	refreshToken?: string;
	[extra: string]: unknown;
}

export interface AuthResolveOptions {
	/**
	 * Force the strategy to bypass its cache and mint fresh credentials. The
	 * adapter uses this after catching a session-expired error — if the second
	 * resolve still returns an expired token, the adapter fails hard rather
	 * than looping.
	 */
	forceRefresh?: boolean;
}

/**
 * Auth-strategy contract shared by every CRM adapter.
 *
 * `resolve()` returns usable credentials. The adapter passes them to the
 * underlying client each call; jsforce/fetch handle the request. On 401
 * (session expired) the adapter calls `resolve({ forceRefresh: true })` once
 * and retries. The adapter is stateless — all token lifecycle lives behind
 * this interface.
 *
 * B3 ships a `StubAuthStrategy` reading from env. The real
 * `SalesforceAuthStrategy` (reads integrations row, hits SFDC token endpoint,
 * persists refreshed tokens) lands in Stack D alongside the integrations
 * entity.
 */
export interface IAuthStrategy {
	resolve(
		integrationId: string,
		opts?: AuthResolveOptions,
	): Promise<CrmCredentials>;
}

/**
 * Capability buckets (ADR-12).
 *
 * `polling` and `streaming` describe desired behavior, not mechanism — an
 * adapter that polls every 500ms is functionally streaming. `single` and
 * `batch` describe outbound shape.
 */
export interface ISyncCapabilities {
	inbound: readonly ("polling" | "streaming")[];
	outbound: readonly ("single" | "batch")[];
}

/**
 * Canonical record union — discriminated by `type` so the sync use case can
 * fan records into the right service.
 */
export type CanonicalCrmRecord =
	| CanonicalOpportunity
	| CanonicalAccount
	| CanonicalContact;

/**
 * Narrow result record type by entity type.
 */
export type CanonicalCrmRecordFor<T extends CrmEntityType> = Extract<
	CanonicalCrmRecord,
	{ type: T }
>;

/**
 * Result of a sync/backfill page. Adapters return the slice they fetched
 * plus an updated cursor value (opaque string — provider decides shape).
 */
export interface SyncResult<R, C> {
	records: R[];
	cursor: C;
	hasMore: boolean;
}

/**
 * Filters for backfill — provider-agnostic subset. Adapters translate into
 * SOQL / HubSpot filters.
 */
export interface BackfillFilters {
	modifiedSince?: Date;
	externalIds?: string[];
	recordTypeExternalIds?: string[];
}

export interface BackfillOptions {
	pageSize?: number;
	/** When set, resume an in-flight backfill (e.g. Bulk API job id). */
	jobId?: string;
}

/**
 * Adapter-side configuration for a sync page (e.g., page size, since-date override).
 */
export interface CrmSyncConfig {
	pageSize?: number;
	/**
	 * When the adapter supports multiple sync modes (polling / CDC / webhook),
	 * the use case chooses. `undefined` lets the adapter pick its best.
	 */
	mode?: "polling" | "streaming";
	/**
	 * Required by adapters that need to resolve per-user dynamic config (e.g.
	 * HubSpot's customProperties lazy-load). SFDC ignores.
	 */
	userId?: string;
}

/**
 * Provider-agnostic CRM port (ADR-1, ADR-10).
 *
 * Implemented by `SalesforceCrmAdapter` (B3) and `HubspotCrmAdapter` (Stack 3).
 * The adapter is the ONLY layer that speaks provider-specific semantics; every
 * boundary it exposes here is canonical.
 */
export interface ICrmPort {
	readonly authStrategy: IAuthStrategy;
	readonly syncCapabilities: ISyncCapabilities;

	// ── Inbound sync ─────────────────────────────────────────────
	sync<T extends CrmEntityType>(
		credentials: CrmCredentials,
		entityType: T,
		cursor: CrmSyncCursor,
		config?: CrmSyncConfig,
	): Promise<SyncResult<CanonicalCrmRecordFor<T>, CrmSyncCursor>>;

	get<T extends CrmEntityType>(
		credentials: CrmCredentials,
		entityType: T,
		externalId: string,
	): Promise<CanonicalCrmRecordFor<T> | null>;

	backfill<T extends CrmEntityType>(
		credentials: CrmCredentials,
		entityType: T,
		filters: BackfillFilters,
		options?: BackfillOptions,
	): Promise<SyncResult<CanonicalCrmRecordFor<T>, CrmSyncCursor>>;

	syncAssociations(
		credentials: CrmCredentials,
		associationType: CrmAssociationType,
		cursor: CrmSyncCursor,
	): Promise<SyncResult<CanonicalAssociation, CrmSyncCursor>>;

	// ── Outbound write ───────────────────────────────────────────
	create(
		credentials: CrmCredentials,
		entityType: CrmEntityType,
		fields: Record<string, unknown>,
	): Promise<{ externalId: string }>;

	update(
		credentials: CrmCredentials,
		entityType: CrmEntityType,
		externalId: string,
		fields: Record<string, unknown>,
	): Promise<void>;

	updateMany(
		credentials: CrmCredentials,
		entityType: CrmEntityType,
		records: { externalId: string; fields: Record<string, unknown> }[],
	): Promise<void>;

	// ── Schema discovery ─────────────────────────────────────────
	describeEntity(
		credentials: CrmCredentials,
		entityType: CrmEntityType,
	): Promise<CrmFieldDescriptor[]>;

	describeStages(
		credentials: CrmCredentials,
		pipelineExternalId?: string,
	): Promise<CanonicalStage[]>;

	describeRecordTypes(
		credentials: CrmCredentials,
		entityType: CrmEntityType,
	): Promise<CanonicalRecordType[]>;

	describePicklists(
		credentials: CrmCredentials,
		entityType: CrmEntityType,
		recordTypeExternalId?: string,
	): Promise<CrmPicklistValues>;
}
