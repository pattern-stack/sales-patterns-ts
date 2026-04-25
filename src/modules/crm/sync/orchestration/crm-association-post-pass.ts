/**
 * CrmAssociationPostPass — opportunity↔contact junction sync.
 *
 * Spec: /specs/2026-04-25-converge-crm-sync-on-subsystem.md §Design Phase 1b
 * Step 4a (R1 #11 — extract the inline `syncOpportunityContacts` method off
 * `SyncCrmEntitiesUseCase` so the new orchestrator can compose it without
 * dragging the legacy use case along).
 *
 * Why a class, not a use case: it's a per-invocation post-pass invoked by
 * the orchestrator after the entity sync runs. Use cases own transactions
 * + emit events; this composer just reads the adapter, runs the
 * association upserts, and returns counts.
 *
 * Why we keep the original method alive: Phase 1b only adds the new
 * injectable. The legacy `SyncCrmEntitiesUseCase.syncOpportunityContacts`
 * stays in production until Phase 2 wiring lands and switches the worker
 * to call the orchestrator. Cutover is a one-line module change.
 *
 * Provider dispatch: takes the registry Maps that the existing CrmModule
 * already populates (`CRM_PORT_REGISTRY`, `CRM_AUTH_STRATEGY_REGISTRY`),
 * picks adapter+auth by `input.provider`. Mirrors `CrmSyncFactory.build`.
 *
 * The `accountIdMap` / `contactIdMap` are not consumed by the post-pass
 * itself — the underlying `OpportunityContactAssociationSyncPort.upsert`
 * resolves opportunity + contact via `findByUserIdAndExternalId` lookups.
 * The maps are accepted on the input shape so the orchestrator can pass
 * its accumulated externalId→localId state for parity with the legacy
 * path; they're available for future optimization (resolve via map first,
 * fall back to repo lookup) without changing the call site.
 */

import { Inject, Injectable } from "@nestjs/common";
import { withAuthRetry } from "@subsystems/auth";
import type { CanonicalAssociation } from "@integrations/canonical/crm/canonical-association";
import type {
	IAuthStrategy,
	ICrmPort,
} from "@integrations/ports/crm.port";
import type {
	CrmAssociationType,
	CrmSyncCursor,
} from "@integrations/ports/crm-types";
import type { CrmAdapterDomain } from "../../constants/adapter-domains";
import type { OpportunityContactAssociationSyncPort } from "../../use-cases/sync-crm-entities.contracts";
import {
	CRM_AUTH_STRATEGY_REGISTRY,
	CRM_PORT_REGISTRY,
} from "../../wiring/constants";

/**
 * DI token for the association sync port. Phase 2 wiring registers this in
 * `crm-sync.module.ts` via `createOpportunityContactAssociationSyncPort`.
 */
export const OPPORTUNITY_CONTACT_ASSOCIATION_SYNC_PORT = Symbol.for(
	"OPPORTUNITY_CONTACT_ASSOCIATION_SYNC_PORT",
);

export interface CrmAssociationPostPassInput {
	provider: CrmAdapterDomain;
	integrationId: string;
	userId: string;
	/** externalId → local id maps from the per-entity sink upsert results. */
	accountIdMap: Map<string, string>;
	contactIdMap: Map<string, string>;
}

export interface CrmAssociationPostPassResult {
	created: number;
	deleted: number;
}

const ASSOCIATION_TYPE: CrmAssociationType = "opportunity_contact";

@Injectable()
export class CrmAssociationPostPass {
	constructor(
		@Inject(CRM_PORT_REGISTRY)
		private readonly adapters: Map<CrmAdapterDomain, ICrmPort>,
		@Inject(CRM_AUTH_STRATEGY_REGISTRY)
		private readonly authStrategies: Map<CrmAdapterDomain, IAuthStrategy>,
		@Inject(OPPORTUNITY_CONTACT_ASSOCIATION_SYNC_PORT)
		private readonly associations: OpportunityContactAssociationSyncPort,
	) {}

	async execute(
		input: CrmAssociationPostPassInput,
	): Promise<CrmAssociationPostPassResult> {
		// The maps are part of the public input shape (orchestrator passes
		// them) so future optimizations can resolve via map before falling
		// back to the repo lookup inside `OpportunityContactAssociationSyncPort.upsert`.
		// Currently the underlying port does its own lookup so the maps go
		// unread on the happy path.
		void input.accountIdMap;
		void input.contactIdMap;

		const adapter = this.adapters.get(input.provider);
		if (!adapter) {
			throw new Error(
				`CrmAssociationPostPass: no adapter for provider '${input.provider}' — check CRM_PORT_REGISTRY`,
			);
		}
		const authStrategy = this.authStrategies.get(input.provider);
		if (!authStrategy) {
			throw new Error(
				`CrmAssociationPostPass: no auth strategy for provider '${input.provider}' — check CRM_AUTH_STRATEGY_REGISTRY`,
			);
		}

		const cursor: CrmSyncCursor = {};
		const page = await withAuthRetry(authStrategy, input.integrationId, (creds) =>
			adapter.syncAssociations(creds, ASSOCIATION_TYPE, cursor),
		);
		if (page.records.length === 0) {
			return { created: 0, deleted: 0 };
		}

		let created = 0;
		for (const record of page.records as CanonicalAssociation[]) {
			await this.associations.upsert({
				userId: input.userId,
				opportunityExternalId: record.sourceExternalId,
				contactExternalId: record.targetExternalId,
				role:
					typeof record.metadata.role === "string"
						? record.metadata.role
						: null,
				isPrimary: Boolean(record.metadata.isPrimary),
				externalId: record.externalId,
			});
			created += 1;
		}

		// Phase 1b doesn't synthesize deletes from the association API — the
		// legacy path didn't either. Soft-delete-on-disappear is a Phase 2+
		// concern (full-set diff vs incremental cursor).
		return { created, deleted: 0 };
	}
}
