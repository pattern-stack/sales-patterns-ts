/**
 * OpportunitySink — ISyncSink<CanonicalOpportunity>.
 *
 * Spec: /specs/2026-04-25-converge-crm-sync-on-subsystem.md §Design §1.
 *
 * Behaviors:
 *   - findByExternalId returns the canonical projection of the local row,
 *     including the merged `fields` bag (R1 #4). `pipelineExternalId` and
 *     `recordTypeExternalId` are projected as `null` — the local row doesn't
 *     carry them, and the differ's per-entity ignore list (configured on
 *     CrmFieldDiffer's wrapped DeepEqualDiffer) skips them so this is safe.
 *   - upsertByExternalId composes OpportunityService + FieldValueService
 *     inside a single db.transaction (ADR-13 revised). Resolves accountId
 *     from accountExternalId via AccountRepository; if the parent isn't yet
 *     present in the DB this run, accountId is left null and reconciled on
 *     the next sync (matches today's behavior in
 *     sync-crm-entities.use-case.ts:190-196).
 *   - softDeleteByExternalId via the entity service.
 *
 * No TypedEventBus injection (R1 #6) — emission is the orchestrator's job
 * after reading back sync_run_items.
 */

import { AccountRepository } from "@modules/accounts/account.repository";
import { FieldDefinitionRepository } from "@modules/field_definitions/field_definition.repository";
import { FieldValueService } from "@modules/field_values/field_value.service";
import type { Opportunity } from "@modules/opportunities/opportunity.entity";
import { OpportunityRepository } from "@modules/opportunities/opportunity.repository";
import { OpportunityService } from "@modules/opportunities/opportunity.service";
import { Inject, Injectable } from "@nestjs/common";
import { DRIZZLE, type DrizzleDB } from "@shared/database/database.module";
import type { DrizzleTx } from "@shared/types/drizzle";
import type { ISyncSink } from "@subsystems/sync";
import type { CanonicalOpportunity } from "@integrations/canonical/crm/canonical-opportunity";
import { suggestDealState } from "@integrations/canonical/crm/suggest-deal-state";

@Injectable()
export class OpportunitySink implements ISyncSink<CanonicalOpportunity> {
	constructor(
		private readonly opportunities: OpportunityService,
		private readonly opportunityRepo: OpportunityRepository,
		private readonly accountRepo: AccountRepository,
		private readonly fieldValues: FieldValueService,
		private readonly fieldDefRepo: FieldDefinitionRepository,
		@Inject(DRIZZLE) private readonly db: DrizzleDB,
	) {}

	async findByExternalId(
		userId: string,
		externalId: string,
	): Promise<CanonicalOpportunity | null> {
		const row = await this.opportunityRepo.findByUserIdAndExternalId(
			userId,
			externalId,
		);
		if (!row) return null;
		const [accountExternalId, fields] = await Promise.all([
			this.accountExternalId(row.accountId),
			this.fieldValues.findMergedByEntity("opportunity", row.id),
		]);
		return this.localToCanonical(row, accountExternalId, fields);
	}

	async upsertByExternalId(
		userId: string,
		record: CanonicalOpportunity,
		provider: string,
	): Promise<{ id: string; saved: CanonicalOpportunity }> {
		// FK is best-effort: if parent account isn't in DB yet, leave null and
		// reconcile on the next sync. Records arrive in modifiedAt order which
		// may not match topo order. Matches sync-crm-entities.use-case.ts:190-196.
		const accountId = record.accountExternalId
			? ((
					await this.accountRepo.findByUserIdAndExternalId(
						userId,
						record.accountExternalId,
					)
				)?.id ?? null)
			: null;

		const canonicalState =
			record.stage !== null
				? suggestDealState(record.stage, record.isClosed, record.isWon)
				: null;

		const write: Partial<Opportunity> = {
			userId,
			externalId: record.externalId,
			provider,
			name: record.name,
			stageName: record.stage,
			canonicalState,
			amount: record.amount !== null ? record.amount.toString() : null,
			closeDate: record.closeDate,
			isClosed: record.isClosed,
			isWon: record.isWon,
			ownerExternalId: record.ownerExternalId,
			accountId,
			providerMetadata: record.providerMetadata,
		};

		return this.db.transaction(async (tx) => {
			const existing = await this.opportunityRepo.findByUserIdAndExternalId(
				userId,
				record.externalId,
			);
			const saved = existing
				? await this.opportunities.update(existing.id, write, tx)
				: await this.opportunities.create(write, tx);

			const filtered = await this.filterKnownFields(
				userId,
				"opportunity",
				record.fields,
			);
			if (Object.keys(filtered).length > 0) {
				await this.fieldValues.upsertFieldsTransactional(
					"opportunity",
					saved.id,
					userId,
					filtered,
					tx as DrizzleTx,
				);
			}

			return {
				id: saved.id,
				saved: this.localToCanonical(
					saved,
					record.accountExternalId,
					record.fields ?? {},
				),
			};
		});
	}

	async softDeleteByExternalId(
		userId: string,
		externalId: string,
	): Promise<{ id: string } | null> {
		const existing = await this.opportunityRepo.findByUserIdAndExternalId(
			userId,
			externalId,
		);
		if (!existing) return null;
		await this.opportunities.delete(existing.id);
		return { id: existing.id };
	}

	private localToCanonical(
		row: Opportunity,
		accountExternalId: string | null,
		fields: Record<string, unknown>,
	): CanonicalOpportunity {
		return {
			type: "opportunity",
			externalId: row.externalId ?? "",
			lastModifiedAt: row.updatedAt,
			fields,
			providerMetadata:
				(row.providerMetadata as Record<string, unknown>) ?? {},
			name: row.name,
			stage: row.stageName,
			amount: row.amount !== null ? Number(row.amount) : null,
			closeDate: row.closeDate,
			isClosed: row.isClosed,
			isWon: row.isWon,
			ownerExternalId: row.ownerExternalId,
			accountExternalId,
			recordTypeExternalId: null,
			// Local row doesn't carry pipeline id directly; canonical projection
			// stays null. The differ's per-entity ignore list (configured on
			// the wrapped DeepEqualDiffer) skips this column so the always-null
			// projection vs adapter's "default"/string never produces a false
			// positive diff. See spec §Design §1 (R1 #3).
			pipelineExternalId: null,
		};
	}

	private async filterKnownFields(
		userId: string,
		entityType: "opportunity" | "account" | "contact",
		fields: Record<string, unknown> | undefined,
	): Promise<Record<string, unknown>> {
		if (!fields || Object.keys(fields).length === 0) return {};
		const defs = await this.fieldDefRepo.findByUserIdAndEntityType(
			userId,
			entityType,
		);
		const known = new Set(defs.map((d) => d.key));
		const out: Record<string, unknown> = {};
		for (const [k, v] of Object.entries(fields)) {
			if (known.has(k)) out[k] = v;
		}
		return out;
	}

	private async accountExternalId(
		localId: string | null,
	): Promise<string | null> {
		if (!localId) return null;
		const acct = await this.accountRepo.findById(localId);
		return acct?.externalId ?? null;
	}
}
