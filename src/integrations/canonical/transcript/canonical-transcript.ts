/**
 * Canonical transcript model.
 *
 * Demonstration twin of the CRM canonical types (`canonical-account.ts`,
 * `canonical-opportunity.ts`, `canonical-contact.ts`) for an entity that
 * lives outside the opportunity / account / contact trio.
 *
 * Shape grounded in the v1 production canonical at
 * `dealbrain/apps/backend/src/applications/use-cases/sync-transcripts.use-case.ts:27`
 * and its consumers (`sync-transcripts.use-case.spec.ts:77-107`,
 * `fathom-transcript.adapter.ts`). Adapters project provider records (Fathom,
 * Gong, Otter, Granola) into this shape; sinks route the typed projection to
 * columns and the `fields` bag to EAV in a single db.transaction (ADR-13
 * revised). The exact field set diverges from v1 in two ways:
 *
 *   1. v1 didn't have an EAV bag — every dynamic property landed on
 *      `providerMetadata`. v2 has structured EAV (`fields`) for queryable
 *      custom properties; v1's `providerMetadata` collapses into the
 *      typed `providerMetadata` here, while flat custom properties on the
 *      provider record route through `fields`.
 *   2. v1's `enrichmentStatus` lifecycle (PENDING/COMPLETE/GIVEN_UP) is out
 *      of scope for the demo — the mock adapter returns "complete" rows.
 *      A real Fathom integration would reintroduce it as a column on the
 *      typed projection.
 *
 * Linked to opportunities via `opportunityExternalId` for the demo —
 * resolved best-effort to a local FK in the sink (matches Phase 1a sink
 * convention from CRM). Multi-meeting / multi-opportunity associations are
 * out of scope.
 */

/** v1 production-grounded source enum. The mock adapter only emits 'fathom-mock'. */
export type TranscriptSource = "fathom" | "fathom-mock" | "gong" | "granola";

export interface CanonicalTranscriptAttendee {
	email: string;
	name: string | null;
}

export interface CanonicalTranscriptSegment {
	speaker: string;
	text: string;
	/** Seconds since recording start. Optional — providers vary. */
	startSeconds?: number;
}

export interface CanonicalTranscript {
	readonly type: "transcript";
	externalId: string;
	lastModifiedAt: Date;
	fields: Record<string, unknown>;
	providerMetadata: Record<string, unknown>;

	// Domain projection — typed columns, mirroring v1's `Transcript` entity:
	source: TranscriptSource;
	title: string;
	occurredAt: Date;
	durationSeconds: number | null;
	creatorName: string | null;
	creatorEmail: string | null;
	attendees: readonly CanonicalTranscriptAttendee[];
	transcript: string | null;
	segments: readonly CanonicalTranscriptSegment[] | null;
	summary: string | null;
	actionItems: string | null;
	calendarEventId: string | null;
	externalLink: string | null;

	// Cross-domain link (best-effort FK resolution per Phase 1a sink convention).
	opportunityExternalId: string | null;
}
