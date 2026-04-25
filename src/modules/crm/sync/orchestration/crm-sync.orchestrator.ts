/**
 * CrmSyncOrchestrator — per-invocation composer for the CRM sync workflow.
 *
 * Spec: /specs/2026-04-25-converge-crm-sync-on-subsystem.md §Design Phase 1b
 * Step 5. NOT a use case under `use-cases/` — it's a single-purpose composer
 * that wires the change-source / sink / differ trio for each entity in
 * topo-sorted order, then runs the association post-pass, and emits the
 * four canonical sync events.
 *
 * Why not a use case: it's not a "business workflow with side effects" in
 * the codegen-patterns sense — it's stateless orchestration glue that
 * delegates every actual write to ExecuteSyncUseCase + post-pass. Treating
 * it as a use case would invert the dependency (sync is the side effect;
 * the orchestrator coordinates).
 *
 * ## Topo order + per-record FK resolution invariant
 *
 * Order: account → contact → opportunity (verified by topological-sort.test.ts).
 * Each sink's `upsertByExternalId` opens its OWN per-record `db.transaction`,
 * so account writes commit BEFORE contact/opportunity sync runs and downstream
 * sinks resolve `accountId` via DB lookup. We do NOT maintain an in-memory
 * accountIdMap for FK resolution within sinks — Phase 1a sinks do best-effort
 * null lookup (validator confirmed this is correct).
 *
 * ## accountIdMap / contactIdMap (built for the post-pass)
 *
 * After each entity-type sync, read the run's items via
 * `SyncRunItemRepository.findBySyncRunId(runId)` and populate the
 * externalId → localId map for that entity type. The map is then handed to
 * `CrmAssociationPostPass.execute()` so the association upserter can resolve
 * junction endpoints by externalId without re-querying.
 *
 * ## Per-record event emission (R1 #6)
 *
 * Sinks have NO TypedEventBus injection (Phase 1a established this). The
 * orchestrator reads back `sync_run_items` after each `executeSync.execute`
 * and emits `crm_entity_persisted` per created/updated row. noop /
 * noop_loopback rows do NOT emit (idempotent re-sync stays silent).
 *
 * ## Loopback suppression
 *
 * Handled at the change-source layer (see hubspot-poll-base.change-source.ts).
 * The orchestrator does NOT pass the loopback store through to
 * ExecuteSyncUseCase — pre-filter is the canonical path per the convergence
 * spec.
 *
 * ## Phase 1b scope
 *
 * Only HubSpot is wired. Salesforce poll change-sources land in Phase 2+.
 * Calling `execute()` with provider='salesforce-crm' throws.
 */

import { Inject, Injectable, Logger } from "@nestjs/common";
import {
	type IChangeSource,
	type ICursorStore,
	type ISyncSink,
	DeepEqualDiffer,
	DEFAULT_IGNORE,
	ExecuteSyncUseCase,
	type ExecuteSyncResult,
	SyncRunRecorderService,
} from "@subsystems/sync";
import { TYPED_EVENT_BUS, TypedEventBus } from "@shared/subsystems/events";
import type { CanonicalAccount } from "@integrations/canonical/crm/canonical-account";
import type { CanonicalContact } from "@integrations/canonical/crm/canonical-contact";
import type { CanonicalOpportunity } from "@integrations/canonical/crm/canonical-opportunity";
import type { CrmEntityType } from "@integrations/ports/crm-types";
import { SyncRunItemRepository } from "@modules/sync_run_items/sync_run_item.repository";
import { CRM_ENTITY_GRAPH } from "../../graph/crm-entity-graph";
import { topologicalSort } from "../../graph/topological-sort";
import type { CrmAdapterDomain } from "../../constants/adapter-domains";
import { CrmFieldDiffer } from "../diff/crm-field-differ";
import { CrmAssociationPostPass } from "./crm-association-post-pass";
import { CrmSubscriptionSeeder } from "./crm-subscription-seeder";

/**
 * DI tokens for the per-canonical sinks + per-(provider, entity) change
 * sources. Phase 2 wiring registers these in `crm-sync.module.ts`. Symbols
 * — not class keys — so the orchestrator decouples from the Phase 1a sink
 * implementations and the Phase 1b change-source classes (consistent with
 * the existing `CRM_PORT_REGISTRY` / `CRM_AUTH_STRATEGY_REGISTRY` /
 * `LOOPBACK_FINGERPRINT_STORE` token convention).
 */
export const OPPORTUNITY_SINK = Symbol.for("OPPORTUNITY_SINK");
export const ACCOUNT_SINK = Symbol.for("ACCOUNT_SINK");
export const CONTACT_SINK = Symbol.for("CONTACT_SINK");
export const HUBSPOT_POLL_OPPORTUNITY_CHANGE_SOURCE = Symbol.for(
	"HUBSPOT_POLL_OPPORTUNITY_CHANGE_SOURCE",
);
export const HUBSPOT_POLL_ACCOUNT_CHANGE_SOURCE = Symbol.for(
	"HUBSPOT_POLL_ACCOUNT_CHANGE_SOURCE",
);
export const HUBSPOT_POLL_CONTACT_CHANGE_SOURCE = Symbol.for(
	"HUBSPOT_POLL_CONTACT_CHANGE_SOURCE",
);
export const SALESFORCE_POLL_OPPORTUNITY_CHANGE_SOURCE = Symbol.for(
	"SALESFORCE_POLL_OPPORTUNITY_CHANGE_SOURCE",
);
export const SALESFORCE_POLL_ACCOUNT_CHANGE_SOURCE = Symbol.for(
	"SALESFORCE_POLL_ACCOUNT_CHANGE_SOURCE",
);
export const SALESFORCE_POLL_CONTACT_CHANGE_SOURCE = Symbol.for(
	"SALESFORCE_POLL_CONTACT_CHANGE_SOURCE",
);

export interface CrmSyncOrchestratorInput {
	integrationId: string;
	userId: string;
	provider: CrmAdapterDomain;
	rootRunId: string;
}

export interface PerEntityCounts {
	created: number;
	updated: number;
	deleted: number;
	noop: number;
}

export interface CrmSyncResult {
	counts: Record<CrmEntityType | "opportunity_contact", PerEntityCounts>;
	runIds: string[];
	cursors: Record<CrmEntityType, unknown>;
	durationMs: number;
}

@Injectable()
export class CrmSyncOrchestrator {
	private readonly logger = new Logger(CrmSyncOrchestrator.name);

	constructor(
		private readonly executeSync: ExecuteSyncUseCase<
			Record<string, unknown>
		>,
		private readonly seeder: CrmSubscriptionSeeder,
		private readonly recorder: SyncRunRecorderService,
		@Inject("ICursorStore") private readonly cursors: ICursorStore,
		private readonly associationPostPass: CrmAssociationPostPass,
		@Inject(OPPORTUNITY_SINK)
		private readonly opportunitySink: ISyncSink<CanonicalOpportunity>,
		@Inject(ACCOUNT_SINK)
		private readonly accountSink: ISyncSink<CanonicalAccount>,
		@Inject(CONTACT_SINK)
		private readonly contactSink: ISyncSink<CanonicalContact>,
		@Inject(HUBSPOT_POLL_OPPORTUNITY_CHANGE_SOURCE)
		private readonly hsOpportunitySource: IChangeSource<CanonicalOpportunity>,
		@Inject(HUBSPOT_POLL_ACCOUNT_CHANGE_SOURCE)
		private readonly hsAccountSource: IChangeSource<CanonicalAccount>,
		@Inject(HUBSPOT_POLL_CONTACT_CHANGE_SOURCE)
		private readonly hsContactSource: IChangeSource<CanonicalContact>,
		@Inject(SALESFORCE_POLL_OPPORTUNITY_CHANGE_SOURCE)
		private readonly sfOpportunitySource: IChangeSource<CanonicalOpportunity>,
		@Inject(SALESFORCE_POLL_ACCOUNT_CHANGE_SOURCE)
		private readonly sfAccountSource: IChangeSource<CanonicalAccount>,
		@Inject(SALESFORCE_POLL_CONTACT_CHANGE_SOURCE)
		private readonly sfContactSource: IChangeSource<CanonicalContact>,
		@Inject(TYPED_EVENT_BUS) private readonly typedEventBus: TypedEventBus,
		private readonly syncRunItems: SyncRunItemRepository,
	) {}

	async execute(input: CrmSyncOrchestratorInput): Promise<CrmSyncResult> {
		const startedAt = Date.now();
		const order = topologicalSort(CRM_ENTITY_GRAPH);

		const tenantMeta = { tenantId: input.userId, rootRunId: input.rootRunId };

		await this.typedEventBus.publish(
			"crm_sync_started",
			input.integrationId,
			{
				integrationId: input.integrationId,
				userId: input.userId,
				provider: input.provider,
				entityTypes: order,
				cursor: null,
			},
			{ metadata: tenantMeta },
		);

		const counts: CrmSyncResult["counts"] = {
			account: { created: 0, updated: 0, deleted: 0, noop: 0 },
			contact: { created: 0, updated: 0, deleted: 0, noop: 0 },
			opportunity: { created: 0, updated: 0, deleted: 0, noop: 0 },
			opportunity_contact: { created: 0, updated: 0, deleted: 0, noop: 0 },
		};
		const runIds: string[] = [];
		const cursors: Record<CrmEntityType, unknown> = {
			account: null,
			contact: null,
			opportunity: null,
		};
		const accountIdMap = new Map<string, string>();
		const contactIdMap = new Map<string, string>();
		// Track the last entity type we attempted; surfaced on failure event so
		// operators can see how far we got before the throw.
		let lastAttempted: CrmEntityType | null = null;

		try {
			for (const entityType of order) {
				lastAttempted = entityType;
				const subscription = await this.seeder.ensure(
					input.integrationId,
					entityType,
				);

				const result = await this.runEntitySync(
					entityType,
					subscription,
					input,
				);
				runIds.push(result.runId);

				// Populate counts from ExecuteSyncResult.counts (already split by op).
				counts[entityType] = {
					created: result.counts.created,
					updated: result.counts.updated,
					deleted: result.counts.deleted,
					noop: result.counts.noop,
				};

				// Read back the items the run wrote and emit per-record events for
				// the non-noop rows. noop / noop_loopback rows stay silent — that's
				// the idempotency guarantee.
				const items = await this.syncRunItems.findBySyncRunId(result.runId);
				for (const item of items) {
					if (item.operation !== "created" && item.operation !== "updated") {
						continue;
					}
					// Defensive guard: created/updated rows MUST carry a localId per the
					// recorder contract (`execute-sync.use-case.ts:213-216`). Skip + log
					// rather than publish with an invalid `""` UUID that would fail the
					// `crmEntityPersistedPayloadSchema`'s strict-uuid validation and
					// trigger a spurious `crm_sync_failed`.
					if (!item.localId) {
						this.logger.warn(
							`crm_sync: skipping ${item.operation} sync_run_item ${item.id} with null localId`,
						);
						continue;
					}
					await this.typedEventBus.publish(
						"crm_entity_persisted",
						input.integrationId,
						{
							integrationId: input.integrationId,
							userId: input.userId,
							provider: input.provider,
							entityType: item.entityType,
							externalId: item.externalId,
							internalId: item.localId,
							operation: item.operation,
							runId: result.runId,
						},
						{ metadata: tenantMeta },
					);
					// Build the externalId → localId map for the post-pass + future
					// in-memory FK resolution.
					if (entityType === "account") {
						accountIdMap.set(item.externalId, item.localId);
					} else if (entityType === "contact") {
						contactIdMap.set(item.externalId, item.localId);
					}
				}

				// Read post-sync cursor from the cursor store. ExecuteSyncUseCase
				// just persisted whatever the change-source last yielded; this
				// surfaces it for the completed event.
				cursors[entityType] = await this.cursors.get(subscription.id);
			}

			// Association post-pass — opportunity_contact junction sync.
			const assocResult = await this.associationPostPass.execute({
				provider: input.provider,
				integrationId: input.integrationId,
				userId: input.userId,
				accountIdMap,
				contactIdMap,
			});
			counts.opportunity_contact.created = assocResult.created;
			counts.opportunity_contact.deleted = assocResult.deleted;

			const durationMs = Date.now() - startedAt;
			await this.typedEventBus.publish(
				"crm_sync_completed",
				input.integrationId,
				{
					integrationId: input.integrationId,
					userId: input.userId,
					provider: input.provider,
					counts: counts as unknown as Record<string, unknown>,
					cursor: cursors as unknown as Record<string, unknown>,
					durationMs,
					runId: null,
				},
				{ metadata: tenantMeta },
			);

			return { counts, runIds, cursors, durationMs };
		} catch (err) {
			await this.typedEventBus.publish(
				"crm_sync_failed",
				input.integrationId,
				{
					integrationId: input.integrationId,
					userId: input.userId,
					provider: input.provider,
					entityType: lastAttempted,
					errorMessage: err instanceof Error ? err.message : String(err),
					errorCode: err instanceof Error ? err.name : null,
					runId: null,
				},
				{ metadata: tenantMeta },
			);
			throw err;
		}
	}

	// ── per-entity dispatch ──────────────────────────────────────────

	private sourcesFor(provider: CrmAdapterDomain): {
		opportunity: IChangeSource<CanonicalOpportunity>;
		account: IChangeSource<CanonicalAccount>;
		contact: IChangeSource<CanonicalContact>;
	} {
		if (provider === "salesforce-crm") {
			return {
				opportunity: this.sfOpportunitySource,
				account: this.sfAccountSource,
				contact: this.sfContactSource,
			};
		}
		// Default: hubspot-crm (and any future provider that hasn't landed yet
		// will also fall here — they'll get a runtime error from the adapter
		// layer rather than a silent misconfiguration).
		return {
			opportunity: this.hsOpportunitySource,
			account: this.hsAccountSource,
			contact: this.hsContactSource,
		};
	}

	private async runEntitySync(
		entityType: CrmEntityType,
		subscription: { id: string; integrationId: string; domain: string } & {
			cursor: unknown;
		},
		input: CrmSyncOrchestratorInput,
	): Promise<ExecuteSyncResult> {
		// Build a CrmFieldDiffer with the entity-specific ignore list. Per
		// spec §Design §1 (R1 #3), `pipelineExternalId` and
		// `recordTypeExternalId` are projected as null on the local-side
		// canonical view (sinks don't carry them on the row); the differ
		// must skip them so a created row doesn't false-positive.
		const ignore = [
			...DEFAULT_IGNORE,
			"pipelineExternalId",
			"recordTypeExternalId",
		];

		// Canonical types lack a string index signature so they don't
		// satisfy `T extends Record<string, unknown>` directly. The differ
		// inspects records structurally; cast into the constrained generic
		// once at construction so the call sites stay readable.
		type DifferRecord = Record<string, unknown> & {
			fields?: Record<string, unknown>;
		};

		const sources = this.sourcesFor(input.provider);

		switch (entityType) {
			case "account": {
				const differ = new CrmFieldDiffer<DifferRecord>(
					new DeepEqualDiffer<DifferRecord>({ ignore }),
				);
				return this.executeSync.execute({
					subscription:
						subscription as unknown as Parameters<
							typeof this.executeSync.execute
						>[0]["subscription"],
					source: sources.account as unknown as IChangeSource<
						Record<string, unknown>
					>,
					sink: this.accountSink as unknown as ISyncSink<
						Record<string, unknown>
					>,
					differ: differ as unknown as Parameters<
						typeof this.executeSync.execute
					>[0]["differ"],
					recorder: this.recorder,
					cursors: this.cursors,
					action: "poll",
					provider: input.provider,
					integrationId: input.integrationId,
					userId: input.userId,
				});
			}
			case "contact": {
				const differ = new CrmFieldDiffer<DifferRecord>(
					new DeepEqualDiffer<DifferRecord>({ ignore }),
				);
				return this.executeSync.execute({
					subscription:
						subscription as unknown as Parameters<
							typeof this.executeSync.execute
						>[0]["subscription"],
					source: sources.contact as unknown as IChangeSource<
						Record<string, unknown>
					>,
					sink: this.contactSink as unknown as ISyncSink<
						Record<string, unknown>
					>,
					differ: differ as unknown as Parameters<
						typeof this.executeSync.execute
					>[0]["differ"],
					recorder: this.recorder,
					cursors: this.cursors,
					action: "poll",
					provider: input.provider,
					integrationId: input.integrationId,
					userId: input.userId,
				});
			}
			case "opportunity": {
				const differ = new CrmFieldDiffer<DifferRecord>(
					new DeepEqualDiffer<DifferRecord>({ ignore }),
				);
				return this.executeSync.execute({
					subscription:
						subscription as unknown as Parameters<
							typeof this.executeSync.execute
						>[0]["subscription"],
					source: sources.opportunity as unknown as IChangeSource<
						Record<string, unknown>
					>,
					sink: this.opportunitySink as unknown as ISyncSink<
						Record<string, unknown>
					>,
					differ: differ as unknown as Parameters<
						typeof this.executeSync.execute
					>[0]["differ"],
					recorder: this.recorder,
					cursors: this.cursors,
					action: "poll",
					provider: input.provider,
					integrationId: input.integrationId,
					userId: input.userId,
				});
			}
		}
	}
}
