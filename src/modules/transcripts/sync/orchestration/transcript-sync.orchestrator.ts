/**
 * TranscriptSyncOrchestrator — per-invocation composer for the transcript
 * sync workflow.
 *
 * Demonstration twin of `CrmSyncOrchestrator`. Diverges from CRM in two
 * key ways:
 *
 *   1. **Single entity, no topo-sort.** CRM orchestrates account → contact
 *      → opportunity in dependency order. Transcripts are a single entity
 *      so `topologicalSort` would be ceremony. We loop a 1-element list
 *      conceptually — written as a single `runEntitySync` call.
 *
 *   2. **No association post-pass.** CRM has an opportunity_contact junction
 *      that requires both endpoints synced first. Transcripts cross-link to
 *      Opportunity via a single FK column resolved best-effort inside the
 *      sink, so no second pass is needed.
 *
 * Same as CRM:
 *   - Composes seeder + change source + sink + differ + ExecuteSyncUseCase.
 *   - Reads back sync_run_items and emits per-record `transcript_persisted`
 *     events for created/updated rows. noop / noop_loopback rows stay silent.
 *   - Brackets the run with `transcript_sync_started` / `transcript_sync_completed`
 *     events; emits `transcript_sync_failed` on terminal error.
 *   - Loopback suppression: not configured (one-way ingest, see change source).
 *
 * ## Event registry caveat
 *
 * The `transcript_*` event YAMLs live under `events/transcript-*.yaml` and
 * MUST be added before this orchestrator runs in production. Until they're
 * registered, `getEventMetadata` throws and `TypedEventBus.publish` would
 * fail. We swallow registry-missing errors here so the orchestrator stays
 * runnable while the YAMLs are pending — the sync itself completes; only
 * the event-emission side-effect is silenced. The PR notes call out this
 * temporary tolerance and the orchestrator (the human) wires the YAMLs
 * before merge.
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
import type { CanonicalTranscript } from "@integrations/canonical/transcript/canonical-transcript";
import { SyncRunItemRepository } from "@modules/sync_run_items/sync_run_item.repository";
import { CrmFieldDiffer } from "@modules/crm/sync/diff/crm-field-differ";
import { TranscriptSubscriptionSeeder } from "./transcript-subscription-seeder";

/**
 * DI tokens for the sink + change source. Mirrors `OPPORTUNITY_SINK` etc
 * from CrmSyncOrchestrator — symbol tokens decouple the orchestrator from
 * the concrete classes.
 */
export const TRANSCRIPT_SINK = Symbol.for("TRANSCRIPT_SINK");
export const FATHOM_MOCK_POLL_TRANSCRIPT_CHANGE_SOURCE = Symbol.for(
	"FATHOM_MOCK_POLL_TRANSCRIPT_CHANGE_SOURCE",
);

/**
 * Adapter domain for the demo. Real Fathom would be `'fathom-transcript'`
 * (matching v1's adapter-domain conventions); the mock variant gets its
 * own slug so the two never collide on the subscription table.
 */
export type TranscriptAdapterDomain = "fathom-mock-transcript";

export interface TranscriptSyncOrchestratorInput {
	integrationId: string;
	userId: string;
	provider: TranscriptAdapterDomain;
	rootRunId: string;
}

export interface TranscriptSyncCounts {
	created: number;
	updated: number;
	deleted: number;
	noop: number;
}

export interface TranscriptSyncResult {
	counts: TranscriptSyncCounts;
	runId: string;
	cursor: unknown;
	durationMs: number;
}

@Injectable()
export class TranscriptSyncOrchestrator {
	private readonly logger = new Logger(TranscriptSyncOrchestrator.name);

	constructor(
		private readonly executeSync: ExecuteSyncUseCase<
			Record<string, unknown>
		>,
		private readonly seeder: TranscriptSubscriptionSeeder,
		private readonly recorder: SyncRunRecorderService,
		@Inject("ICursorStore") private readonly cursors: ICursorStore,
		@Inject(TRANSCRIPT_SINK)
		private readonly transcriptSink: ISyncSink<CanonicalTranscript>,
		@Inject(FATHOM_MOCK_POLL_TRANSCRIPT_CHANGE_SOURCE)
		private readonly transcriptSource: IChangeSource<CanonicalTranscript>,
		@Inject(TYPED_EVENT_BUS) private readonly typedEventBus: TypedEventBus,
		private readonly syncRunItems: SyncRunItemRepository,
	) {}

	async execute(
		input: TranscriptSyncOrchestratorInput,
	): Promise<TranscriptSyncResult> {
		const startedAt = Date.now();
		const tenantMeta = { tenantId: input.userId, rootRunId: input.rootRunId };

		await this.publishSafe("transcript_sync_started", input.integrationId, {
			integrationId: input.integrationId,
			userId: input.userId,
			provider: input.provider,
			cursor: null,
		}, tenantMeta);

		const counts: TranscriptSyncCounts = {
			created: 0,
			updated: 0,
			deleted: 0,
			noop: 0,
		};

		try {
			const subscription = await this.seeder.ensure(input.integrationId);

			const result = await this.runEntitySync(subscription, input);

			counts.created = result.counts.created;
			counts.updated = result.counts.updated;
			counts.deleted = result.counts.deleted;
			counts.noop = result.counts.noop;

			// Per-record event emission. noop / noop_loopback rows stay silent —
			// idempotency guarantee carried over from CRM.
			const items = await this.syncRunItems.findBySyncRunId(result.runId);
			for (const item of items) {
				if (item.operation !== "created" && item.operation !== "updated") {
					continue;
				}
				if (!item.localId) {
					this.logger.warn(
						`transcript_sync: skipping ${item.operation} sync_run_item ${item.id} with null localId`,
					);
					continue;
				}
				await this.publishSafe(
					"transcript_persisted",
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
					tenantMeta,
				);
			}

			const cursor = await this.cursors.get(subscription.id);
			const durationMs = Date.now() - startedAt;

			await this.publishSafe("transcript_sync_completed", input.integrationId, {
				integrationId: input.integrationId,
				userId: input.userId,
				provider: input.provider,
				counts: counts as unknown as Record<string, unknown>,
				cursor: cursor as unknown as Record<string, unknown> | null,
				durationMs,
				runId: result.runId,
			}, tenantMeta);

			return {
				counts,
				runId: result.runId,
				cursor,
				durationMs,
			};
		} catch (err) {
			await this.publishSafe("transcript_sync_failed", input.integrationId, {
				integrationId: input.integrationId,
				userId: input.userId,
				provider: input.provider,
				errorMessage: err instanceof Error ? err.message : String(err),
				errorCode: err instanceof Error ? err.name : null,
				runId: null,
			}, tenantMeta);
			throw err;
		}
	}

	// ── per-entity dispatch ──────────────────────────────────────────

	private async runEntitySync(
		subscription: { id: string; integrationId: string; domain: string } & {
			cursor: unknown;
		},
		input: TranscriptSyncOrchestratorInput,
	): Promise<ExecuteSyncResult> {
		// Reuse CrmFieldDiffer — the EAV-bag-aware wrapper handles the same
		// shape (typed columns + `fields` Record). DeepEqualDiffer ignores
		// the standard row-metadata columns; transcript-specific columns
		// (creator_email is rfc-stable, durationSeconds is provider-stable)
		// don't need additional ignores for the noop floor to hold on
		// idempotent re-fetches.
		type DifferRecord = Record<string, unknown> & {
			fields?: Record<string, unknown>;
		};
		const differ = new CrmFieldDiffer<DifferRecord>(
			new DeepEqualDiffer<DifferRecord>({ ignore: [...DEFAULT_IGNORE] }),
		);

		return this.executeSync.execute({
			subscription:
				subscription as unknown as Parameters<
					typeof this.executeSync.execute
				>[0]["subscription"],
			source: this.transcriptSource as unknown as IChangeSource<
				Record<string, unknown>
			>,
			sink: this.transcriptSink as unknown as ISyncSink<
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

	/**
	 * Best-effort event publish.
	 *
	 * `TypedEventBus.publish` looks the event type up in the codegen-emitted
	 * `eventRegistry` and throws when the type isn't declared. Until the
	 * `transcript_*` event YAMLs are added to `events/` and codegen has
	 * regenerated `src/shared/subsystems/events/generated/registry.ts`,
	 * publishes for these types throw. We swallow that single failure mode
	 * with a warn log so the orchestrator's main work (the sync itself)
	 * isn't blocked. Once the YAMLs land + codegen runs, this catch is a
	 * no-op and emission proceeds normally.
	 *
	 * Cast to `string` because the event types are unknown to the registry's
	 * typed surface today; once registered they become `EventTypeName` and
	 * the cast can be removed.
	 */
	private async publishSafe(
		type: string,
		aggregateId: string,
		payload: Record<string, unknown>,
		metadata: Record<string, unknown>,
	): Promise<void> {
		try {
			await this.typedEventBus.publish(
				type as never,
				aggregateId,
				payload as never,
				{ metadata },
			);
		} catch (err) {
			const msg = err instanceof Error ? err.message : String(err);
			if (msg.includes("No registry entry for event type")) {
				this.logger.warn(
					`transcript_sync: event type '${type}' not registered yet — skipping emission. ` +
						`Add events/${type}.yaml + run codegen to enable.`,
				);
				return;
			}
			throw err;
		}
	}
}
