/**
 * FathomMockPollTranscriptChangeSource — IChangeSource<CanonicalTranscript>.
 *
 * Demonstration twin of `HubSpotPollAccountChangeSource` /
 * `HubSpotPollContactChangeSource` / `HubSpotPollOpportunityChangeSource`.
 * Wraps `FathomMockTranscriptAdapter` and yields each fixture record as a
 * `Change<CanonicalTranscript>` with `operation: 'updated'`. The orchestrator
 * + sink reconcile created vs updated via existence check.
 *
 * ## Cursor shape
 *
 * `{ recordedAtSince: string }` — ISO timestamp of the highest `occurredAt`
 * yielded so far. Real Fathom adapter (v1) uses a richer cursor with
 * `lastCreatedAt` + `pageCursor` + `traversalPageCount`; the mock collapses
 * to the high-water-mark shape per the demo brief.
 *
 * ## Loopback pre-filter
 *
 * Deliberately omitted. Transcripts aren't writeback-capable in the demo
 * (one-way ingest from Fathom into Dealbrain — Fathom isn't going to read
 * our writes back), so loopback isn't a concern. A real two-way integration
 * (e.g. pushing summary edits to Fathom) would re-introduce loopback at
 * this seam.
 *
 * ## Auth
 *
 * Stub credentials (`{ apiToken: 'mock' }`) — no IntegrationService /
 * OAuth refresh wiring on the demo path. The PR notes call out wiring this
 * through `OAuth2RefreshStrategy` from `@subsystems/auth` if the demo
 * graduates to a real Fathom integration.
 */

import { Inject, Injectable } from "@nestjs/common";
import type { CanonicalTranscript } from "@integrations/canonical/transcript/canonical-transcript";
import type { ITranscriptPort } from "@integrations/ports/transcript-port";
import type { SyncSubscription } from "@modules/sync_subscriptions/sync_subscription.entity";
import type { Change, IChangeSource } from "@subsystems/sync";

/**
 * DI token for the Fathom-mock adapter binding. Module wiring binds the
 * concrete `FathomMockTranscriptAdapter` here, so the change source stays
 * decoupled from the adapter class.
 */
export const FATHOM_MOCK_TRANSCRIPT_ADAPTER = Symbol.for(
	"FATHOM_MOCK_TRANSCRIPT_ADAPTER",
);

/**
 * Cursor stored on `sync_subscriptions.cursor` for the Fathom-mock poll
 * change source. Single-key bag matches the simplest possible high-water-
 * mark advance. Real Fathom adapter shape is richer (see v1's
 * `FathomSyncCursor`).
 */
export interface FathomMockPollCursor {
	recordedAtSince: string;
}

@Injectable()
export class FathomMockPollTranscriptChangeSource
	implements IChangeSource<CanonicalTranscript>
{
	readonly label = "fathom-mock-poll-transcript";

	constructor(
		@Inject(FATHOM_MOCK_TRANSCRIPT_ADAPTER)
		private readonly adapter: ITranscriptPort,
	) {}

	async *listChanges(
		subscription: SyncSubscription,
	): AsyncIterable<Change<CanonicalTranscript>> {
		const stored =
			(subscription.cursor as FathomMockPollCursor | null) ?? null;
		const since = stored?.recordedAtSince
			? new Date(stored.recordedAtSince)
			: null;

		// Stub credentials — see class docblock. Real integration plumbs through
		// IntegrationService + OAuth2RefreshStrategy.
		const result = await this.adapter.listChanges({
			creds: { apiToken: "mock" },
			since,
		});

		for (const record of result.records) {
			// Polling can't distinguish created/updated/deleted; ExecuteSyncUseCase
			// reconciles via sink.findByExternalId. Same convention as the
			// HubSpot poll change-sources.
			const cursorIso = record.occurredAt.toISOString();
			yield {
				externalId: record.externalId,
				operation: "updated",
				record,
				cursor: { recordedAtSince: cursorIso } satisfies FathomMockPollCursor,
				source: "poll",
			};
		}
	}
}
