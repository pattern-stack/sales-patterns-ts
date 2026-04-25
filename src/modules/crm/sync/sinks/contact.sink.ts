/**
 * ContactSink — ISyncSink<CanonicalContact>.
 *
 * Spec: /specs/2026-04-25-converge-crm-sync-on-subsystem.md §Design §1.
 *
 * Behaviors:
 *   - findByExternalId returns the canonical projection of the local row,
 *     including the merged `fields` bag (R1 #4).
 *   - upsertByExternalId composes ContactService + FieldValueService inside
 *     a single db.transaction (ADR-13 revised). Resolves accountId from
 *     accountExternalId via AccountRepository; if the parent isn't yet
 *     present in the DB this run, accountId is left null and reconciled on
 *     the next sync (matches today's behavior in
 *     sync-crm-entities.use-case.ts:190-196).
 *   - softDeleteByExternalId via the entity service.
 *
 * No TypedEventBus injection (R1 #6) — emission is the orchestrator's job
 * after reading back sync_run_items.
 */

import { AccountRepository } from "@modules/accounts/account.repository";
import type { Contact } from "@modules/contacts/contact.entity";
import { ContactRepository } from "@modules/contacts/contact.repository";
import { ContactService } from "@modules/contacts/contact.service";
import { FieldDefinitionRepository } from "@modules/field_definitions/field_definition.repository";
import { FieldValueService } from "@modules/field_values/field_value.service";
import { Inject, Injectable } from "@nestjs/common";
import { DRIZZLE, type DrizzleDB } from "@shared/database/database.module";
import type { DrizzleTx } from "@shared/types/drizzle";
import type { ISyncSink } from "@subsystems/sync";
import type { CanonicalContact } from "@integrations/canonical/crm/canonical-contact";

@Injectable()
export class ContactSink implements ISyncSink<CanonicalContact> {
	constructor(
		private readonly contacts: ContactService,
		private readonly contactRepo: ContactRepository,
		private readonly accountRepo: AccountRepository,
		private readonly fieldValues: FieldValueService,
		private readonly fieldDefRepo: FieldDefinitionRepository,
		@Inject(DRIZZLE) private readonly db: DrizzleDB,
	) {}

	async findByExternalId(
		userId: string,
		externalId: string,
	): Promise<CanonicalContact | null> {
		const row = await this.contactRepo.findByUserIdAndExternalId(
			userId,
			externalId,
		);
		if (!row) return null;
		const [accountExternalId, fields] = await Promise.all([
			this.accountExternalId(row.accountId),
			this.fieldValues.findMergedByEntity("contact", row.id),
		]);
		return this.localToCanonical(row, accountExternalId, fields);
	}

	async upsertByExternalId(
		userId: string,
		record: CanonicalContact,
		provider: string,
	): Promise<{ id: string; saved: CanonicalContact }> {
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

		const write: Partial<Contact> = {
			userId,
			externalId: record.externalId,
			provider,
			firstName: record.firstName,
			lastName: record.lastName,
			email: record.email,
			accountId,
			providerMetadata: record.providerMetadata,
		};

		return this.db.transaction(async (tx) => {
			const existing = await this.contactRepo.findByUserIdAndExternalId(
				userId,
				record.externalId,
			);
			const saved = existing
				? await this.contacts.update(existing.id, write, tx)
				: await this.contacts.create(write, tx);

			const filtered = await this.filterKnownFields(
				userId,
				"contact",
				record.fields,
			);
			if (Object.keys(filtered).length > 0) {
				await this.fieldValues.upsertFieldsTransactional(
					"contact",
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
		const existing = await this.contactRepo.findByUserIdAndExternalId(
			userId,
			externalId,
		);
		if (!existing) return null;
		await this.contacts.delete(existing.id);
		return { id: existing.id };
	}

	private localToCanonical(
		row: Contact,
		accountExternalId: string | null,
		fields: Record<string, unknown>,
	): CanonicalContact {
		return {
			type: "contact",
			externalId: row.externalId ?? "",
			lastModifiedAt: row.updatedAt,
			fields,
			providerMetadata:
				(row.providerMetadata as Record<string, unknown>) ?? {},
			firstName: row.firstName,
			lastName: row.lastName,
			email: row.email,
			accountExternalId,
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
