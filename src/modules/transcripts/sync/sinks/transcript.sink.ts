/**
 * TranscriptSink — ISyncSink<CanonicalTranscript>.
 *
 * Demonstration twin of `AccountSink` / `OpportunitySink` / `ContactSink`.
 * Proves the convergence-pattern's reach: the sink contract works for an
 * entity outside the CRM trio with no changes to the protocol.
 *
 * Behaviors (mirror Phase 1a sinks, ADR-13 revised):
 *   - findByExternalId returns the canonical projection of the local row,
 *     including the merged `fields` bag via FieldValueService.findMergedByEntity.
 *   - upsertByExternalId composes TranscriptService + FieldValueService inside
 *     a single db.transaction. opportunityExternalId resolves via repo lookup;
 *     best-effort-null on miss (matches Phase 1a sink convention — records
 *     arrive in modifiedAt order, not topo order; reconciles on the next
 *     sync if the parent opportunity hadn't landed yet).
 *   - softDeleteByExternalId via the entity service.
 *
 * No TypedEventBus injection — orchestrator emits per-record events after
 * reading back sync_run_items (Phase 1b convention).
 *
 * EAV note: `FieldValueService.upsertFieldsTransactional` and
 * `FieldDefinitionRepository.findByUserIdAndEntityType` are typed for the
 * CRM trio (`'opportunity' | 'account' | 'contact'`). The transcript demo
 * uses a single-site cast to satisfy those strictly-typed signatures —
 * the EAV plumbing handles arbitrary entity types at the table level
 * (entityType column on field_definitions / field_values is `text`), so
 * the cast is contract-shaped only. A follow-up to broaden the signatures
 * once a third entity-family lands EAV is documented in the PR.
 */

import type {
	CanonicalTranscript,
	CanonicalTranscriptAttendee,
	CanonicalTranscriptSegment,
} from "@integrations/canonical/transcript/canonical-transcript";
import type { Transcript } from "@modules/transcripts/transcript.entity";
import { TranscriptRepository } from "@modules/transcripts/transcript.repository";
import { TranscriptService } from "@modules/transcripts/transcript.service";
import { OpportunityRepository } from "@modules/opportunities/opportunity.repository";
import { FieldDefinitionRepository } from "@modules/field_definitions/field_definition.repository";
import { FieldValueService } from "@modules/field_values/field_value.service";
import { Inject, Injectable } from "@nestjs/common";
import { DRIZZLE, type DrizzleDB } from "@shared/database/database.module";
import type { DrizzleTx } from "@shared/types/drizzle";
import type { ISyncSink } from "@subsystems/sync";

/** Cast target for the CRM-typed FieldValueService surface. See class docblock. */
type CrmFieldEntityType = "opportunity" | "account" | "contact";

@Injectable()
export class TranscriptSink implements ISyncSink<CanonicalTranscript> {
	constructor(
		private readonly transcripts: TranscriptService,
		private readonly transcriptRepo: TranscriptRepository,
		private readonly opportunityRepo: OpportunityRepository,
		private readonly fieldValues: FieldValueService,
		private readonly fieldDefRepo: FieldDefinitionRepository,
		@Inject(DRIZZLE) private readonly db: DrizzleDB,
	) {}

	async findByExternalId(
		userId: string,
		externalId: string,
	): Promise<CanonicalTranscript | null> {
		const row = await this.transcriptRepo.findByUserIdAndExternalId(
			userId,
			externalId,
		);
		if (!row) return null;
		const [opportunityExternalId, fields] = await Promise.all([
			this.opportunityExternalId(row.opportunityId),
			this.fieldValues.findMergedByEntity("transcript", row.id),
		]);
		return this.localToCanonical(row, opportunityExternalId, fields);
	}

	async upsertByExternalId(
		userId: string,
		record: CanonicalTranscript,
		provider: string,
	): Promise<{ id: string; saved: CanonicalTranscript }> {
		// Best-effort cross-domain FK: if the parent opportunity isn't in DB
		// yet, leave null and reconcile on the next sync. Same convention as
		// AccountSink's parent self-FK + OpportunitySink's account FK.
		const opportunityId = record.opportunityExternalId
			? ((
					await this.opportunityRepo.findByUserIdAndExternalId(
						userId,
						record.opportunityExternalId,
					)
				)?.id ?? null)
			: null;

		const write: Partial<Transcript> = {
			userId,
			externalId: record.externalId,
			provider,
			opportunityId,
			source: record.source,
			title: record.title,
			occurredAt: record.occurredAt,
			durationSeconds: record.durationSeconds,
			creatorName: record.creatorName,
			creatorEmail: record.creatorEmail,
			// Drizzle treats jsonb columns as `unknown`; cast through a structured
			// shape so the readonly array contract from canonical survives the
			// write path.
			attendees: record.attendees as unknown as Transcript["attendees"],
			transcript: record.transcript,
			segments: record.segments as unknown as Transcript["segments"],
			summary: record.summary,
			actionItems: record.actionItems,
			calendarEventId: record.calendarEventId,
			externalLink: record.externalLink,
			providerMetadata: record.providerMetadata,
		};

		return this.db.transaction(async (tx) => {
			const existing = await this.transcriptRepo.findByUserIdAndExternalId(
				userId,
				record.externalId,
			);
			const saved = existing
				? await this.transcripts.update(existing.id, write, tx)
				: await this.transcripts.create(write, tx);

			const filtered = await this.filterKnownFields(userId, record.fields);
			if (Object.keys(filtered).length > 0) {
				await this.fieldValues.upsertFieldsTransactional(
					"transcript",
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
					record.opportunityExternalId,
					record.fields ?? {},
				),
			};
		});
	}

	async softDeleteByExternalId(
		userId: string,
		externalId: string,
	): Promise<{ id: string } | null> {
		const existing = await this.transcriptRepo.findByUserIdAndExternalId(
			userId,
			externalId,
		);
		if (!existing) return null;
		await this.transcripts.delete(existing.id);
		return { id: existing.id };
	}

	private localToCanonical(
		row: Transcript,
		opportunityExternalId: string | null,
		fields: Record<string, unknown>,
	): CanonicalTranscript {
		// Drizzle's jsonb default is `[]`; runtime shape matches the readonly
		// contract on canonical. Cast through unknown to silence the strict
		// readonly narrowing.
		const attendees = (row.attendees ??
			[]) as unknown as readonly CanonicalTranscriptAttendee[];
		const segments = (row.segments ??
			null) as unknown as readonly CanonicalTranscriptSegment[] | null;
		return {
			type: "transcript",
			externalId: row.externalId ?? "",
			lastModifiedAt: row.updatedAt,
			fields,
			providerMetadata:
				(row.providerMetadata as Record<string, unknown>) ?? {},
			source: row.source as CanonicalTranscript["source"],
			title: row.title,
			occurredAt: row.occurredAt,
			durationSeconds: row.durationSeconds,
			creatorName: row.creatorName,
			creatorEmail: row.creatorEmail,
			attendees,
			transcript: row.transcript,
			segments,
			summary: row.summary,
			actionItems: row.actionItems,
			calendarEventId: row.calendarEventId,
			externalLink: row.externalLink,
			opportunityExternalId,
		};
	}

	private async filterKnownFields(
		userId: string,
		fields: Record<string, unknown> | undefined,
	): Promise<Record<string, unknown>> {
		if (!fields || Object.keys(fields).length === 0) return {};
		// Cast: see class docblock — FieldDefinitionRepository's signature is
		// CRM-trio narrowed; the underlying table schema accepts any entity
		// type. Broaden upstream when EAV expands beyond CRM (see PR notes).
		const defs = await this.fieldDefRepo.findByUserIdAndEntityType(
			userId,
			"transcript" as unknown as CrmFieldEntityType,
		);
		const known = new Set(defs.map((d) => d.key));
		const out: Record<string, unknown> = {};
		for (const [k, v] of Object.entries(fields)) {
			if (known.has(k)) out[k] = v;
		}
		return out;
	}

	private async opportunityExternalId(
		localId: string | null,
	): Promise<string | null> {
		if (!localId) return null;
		const opp = await this.opportunityRepo.findById(localId);
		return opp?.externalId ?? null;
	}
}
