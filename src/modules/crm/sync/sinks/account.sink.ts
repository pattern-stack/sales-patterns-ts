/**
 * AccountSink — ISyncSink<CanonicalAccount>.
 *
 * Spec: /specs/2026-04-25-converge-crm-sync-on-subsystem.md §Design §1.
 *
 * Behaviors:
 *   - findByExternalId returns the canonical projection of the local row,
 *     including the merged `fields` bag (R1 #4).
 *   - upsertByExternalId composes AccountService + FieldValueService inside
 *     a single db.transaction (ADR-13 revised). Self-FK on parent account
 *     resolves via repo lookup; if parent isn't yet present in the DB this
 *     run, parentAccountId is left null and reconciled on the next sync
 *     (matches today's behavior in sync-crm-entities.use-case.ts:190-196).
 *   - softDeleteByExternalId via the entity service.
 *
 * No TypedEventBus injection (R1 #6) — emission is the orchestrator's job
 * after reading back sync_run_items.
 */

import type { Account } from "@modules/accounts/account.entity";
import { AccountRepository } from "@modules/accounts/account.repository";
import { AccountService } from "@modules/accounts/account.service";
import { FieldDefinitionRepository } from "@modules/field_definitions/field_definition.repository";
import { FieldValueService } from "@modules/field_values/field_value.service";
import { Inject, Injectable } from "@nestjs/common";
import { DRIZZLE, type DrizzleDB } from "@shared/database/database.module";
import type { DrizzleTx } from "@shared/types/drizzle";
import type { ISyncSink } from "@subsystems/sync";
import type { CanonicalAccount } from "@integrations/canonical/crm/canonical-account";

@Injectable()
export class AccountSink implements ISyncSink<CanonicalAccount> {
	constructor(
		private readonly accounts: AccountService,
		private readonly accountRepo: AccountRepository,
		private readonly fieldValues: FieldValueService,
		private readonly fieldDefRepo: FieldDefinitionRepository,
		@Inject(DRIZZLE) private readonly db: DrizzleDB,
	) {}

	async findByExternalId(
		userId: string,
		externalId: string,
	): Promise<CanonicalAccount | null> {
		const row = await this.accountRepo.findByUserIdAndExternalId(
			userId,
			externalId,
		);
		if (!row) return null;
		const [parentExternalId, fields] = await Promise.all([
			this.parentExternalId(row.parentAccountId),
			this.fieldValues.findMergedByEntity("account", row.id),
		]);
		return this.localToCanonical(row, parentExternalId, fields);
	}

	async upsertByExternalId(
		userId: string,
		record: CanonicalAccount,
		provider: string,
	): Promise<{ id: string; saved: CanonicalAccount }> {
		// Self-FK is best-effort: if parent isn't in DB yet, leave null and let
		// the next sync reconcile (records arrive in modifiedAt order, not topo
		// order). Matches sync-crm-entities.use-case.ts:190-196.
		const parentAccountId = record.parentAccountExternalId
			? ((
					await this.accountRepo.findByUserIdAndExternalId(
						userId,
						record.parentAccountExternalId,
					)
				)?.id ?? null)
			: null;

		const write: Partial<Account> = {
			userId,
			externalId: record.externalId,
			provider,
			name: record.name,
			website: record.website,
			parentAccountId,
			providerMetadata: record.providerMetadata,
		};

		return this.db.transaction(async (tx) => {
			const existing = await this.accountRepo.findByUserIdAndExternalId(
				userId,
				record.externalId,
			);
			const saved = existing
				? await this.accounts.update(existing.id, write, tx)
				: await this.accounts.create(write, tx);

			const filtered = await this.filterKnownFields(
				userId,
				"account",
				record.fields,
			);
			if (Object.keys(filtered).length > 0) {
				await this.fieldValues.upsertFieldsTransactional(
					"account",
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
					record.parentAccountExternalId,
					record.fields ?? {},
				),
			};
		});
	}

	async softDeleteByExternalId(
		userId: string,
		externalId: string,
	): Promise<{ id: string } | null> {
		const existing = await this.accountRepo.findByUserIdAndExternalId(
			userId,
			externalId,
		);
		if (!existing) return null;
		await this.accounts.delete(existing.id);
		return { id: existing.id };
	}

	private localToCanonical(
		row: Account,
		parentAccountExternalId: string | null,
		fields: Record<string, unknown>,
	): CanonicalAccount {
		return {
			type: "account",
			externalId: row.externalId ?? "",
			lastModifiedAt: row.updatedAt,
			fields,
			providerMetadata:
				(row.providerMetadata as Record<string, unknown>) ?? {},
			name: row.name,
			website: row.website,
			parentAccountExternalId,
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

	private async parentExternalId(
		localId: string | null,
	): Promise<string | null> {
		if (!localId) return null;
		const acct = await this.accountRepo.findById(localId);
		return acct?.externalId ?? null;
	}
}
