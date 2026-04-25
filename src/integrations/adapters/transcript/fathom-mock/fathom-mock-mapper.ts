/**
 * Mock-Fathom → canonical translation.
 *
 * Mirrors `hubspot-mapper.ts` in shape: every provider field lands on the
 * canonical `fields` bag; typed properties are projected for table columns.
 * The sink splits the bag downstream into columns + EAV rows (ADR-13 revised).
 *
 * Provider record shape mirrors v1's `FathomMeeting` from
 * `dealbrain/apps/backend/src/infrastructure/integrations/clients/fathom/fathom.types`
 * plus a small `properties` overlay for arbitrary custom Fathom fields the
 * EAV bag will carry. The full v1 Fathom adapter pulls a 3-call sequence
 * (meetings list + per-meeting transcript + per-meeting summary); this mock
 * collapses to a single fixture call returning pre-enriched canonicals.
 *
 * `pickStableFields` filters provider-internal fields that mutate on every
 * fetch regardless of user action — same role as `HUBSPOT_UNSTABLE_FIELDS`
 * in the HubSpot mapper. `FATHOM_UNSTABLE_FIELDS` is intentionally narrow:
 * Fathom's exposed properties don't churn the way HubSpot's do, so we add
 * entries lazily as observed in real diffs (per build-first-extract-later).
 *
 * When a third transcript provider lands and the same shape repeats, lift
 * to a typed `unstableFields()` hook on a base TranscriptMapper.
 */

import type {
	CanonicalTranscript,
	CanonicalTranscriptAttendee,
	CanonicalTranscriptSegment,
} from "@integrations/canonical/transcript/canonical-transcript";

/**
 * Provider-internal record shape returned by the mock adapter. Top-level
 * identifiers + a `properties` bag of arbitrary key/value pairs from the
 * provider API (so EAV has somewhere to land custom Fathom properties).
 *
 * Shape derived from v1's `FathomMeeting` at
 * `infrastructure/integrations/clients/fathom/fathom.types` (recording_id,
 * created_at, recording_start_time, calendar_invitees, organizer, summary,
 * action_items) + a `transcript_entries` overlay so the mock can deliver
 * pre-enriched canonicals in one call.
 */
export interface FathomMockTranscript {
	recording_id: string;
	created_at: string;
	recording_start_time: string;
	recording_duration_seconds?: number;
	title: string;
	external_link?: string;
	calendar_event_id?: string;
	organizer?: { name: string; email: string };
	calendar_invitees?: Array<{ name?: string; email: string }>;
	transcript_text?: string;
	transcript_entries?: Array<{
		speaker: string;
		text: string;
		start_seconds?: number;
	}>;
	summary?: string;
	action_items?: string;
	properties?: Record<string, unknown>;
}

/**
 * Provider-internal fields we'd drop at the mapper layer once observed in a
 * live sync diff. Empty today — Fathom's exposed properties don't auto-
 * mutate the way HubSpot's hs_* counters do (verified empirically in v1's
 * Fathom integration). Add entries here when an unstable field is observed
 * in a sync diff (per build-first-extract-later).
 *
 * The constant exists to demonstrate the convergence-pattern's reach: every
 * provider mapper has the same hook, even when the set is currently empty.
 */
const FATHOM_UNSTABLE_FIELDS: ReadonlySet<string> = new Set<string>([
	// (intentionally empty — to be populated when observed in live diff)
]);

function pickStableFields(
	props: Record<string, unknown>,
): Record<string, unknown> {
	const out: Record<string, unknown> = {};
	for (const [k, v] of Object.entries(props)) {
		if (FATHOM_UNSTABLE_FIELDS.has(k)) continue;
		out[k] = v;
	}
	return out;
}

function parseDate(value: unknown): Date | null {
	if (value == null || value === "") return null;
	if (value instanceof Date) return value;
	const s = typeof value === "string" ? value : String(value);
	const d = new Date(s);
	return Number.isNaN(d.getTime()) ? null : d;
}

function toNumber(value: unknown): number | null {
	if (value == null || value === "") return null;
	const n = typeof value === "number" ? value : Number(value);
	return Number.isNaN(n) ? null : n;
}

function stringOrNull(value: unknown): string | null {
	return typeof value === "string" && value.length > 0 ? value : null;
}

function asAttendees(
	invitees: FathomMockTranscript["calendar_invitees"],
): readonly CanonicalTranscriptAttendee[] {
	if (!Array.isArray(invitees)) return [];
	return invitees
		.map<CanonicalTranscriptAttendee | null>((p) => {
			if (!p || typeof p.email !== "string" || p.email.length === 0)
				return null;
			return {
				email: p.email,
				name: stringOrNull(p.name),
			};
		})
		.filter((a): a is CanonicalTranscriptAttendee => a !== null);
}

function asSegments(
	entries: FathomMockTranscript["transcript_entries"],
): readonly CanonicalTranscriptSegment[] | null {
	if (!Array.isArray(entries) || entries.length === 0) return null;
	return entries
		.map<CanonicalTranscriptSegment | null>((e) => {
			if (
				!e ||
				typeof e.speaker !== "string" ||
				typeof e.text !== "string"
			)
				return null;
			const seg: CanonicalTranscriptSegment = {
				speaker: e.speaker,
				text: e.text,
			};
			if (typeof e.start_seconds === "number") {
				seg.startSeconds = e.start_seconds;
			}
			return seg;
		})
		.filter((s): s is CanonicalTranscriptSegment => s !== null);
}

function providerMetadata(
	rec: FathomMockTranscript,
): Record<string, unknown> {
	return {
		fathomRecordingId: rec.recording_id,
		createdAt: rec.created_at,
		recordingStartTime: rec.recording_start_time,
	};
}

export function toCanonicalTranscript(
	rec: FathomMockTranscript,
): CanonicalTranscript {
	const props = rec.properties ?? {};
	const occurredAt =
		parseDate(rec.recording_start_time) ?? parseDate(rec.created_at) ?? new Date(0);
	return {
		type: "transcript",
		externalId: rec.recording_id,
		lastModifiedAt: parseDate(rec.created_at) ?? new Date(0),
		fields: pickStableFields(props),
		providerMetadata: providerMetadata(rec),
		source: "fathom-mock",
		title: rec.title,
		occurredAt,
		durationSeconds: toNumber(rec.recording_duration_seconds),
		creatorName: rec.organizer ? rec.organizer.name : null,
		creatorEmail: rec.organizer ? rec.organizer.email : null,
		attendees: asAttendees(rec.calendar_invitees),
		transcript: stringOrNull(rec.transcript_text),
		segments: asSegments(rec.transcript_entries),
		summary: stringOrNull(rec.summary),
		actionItems: stringOrNull(rec.action_items),
		calendarEventId: stringOrNull(rec.calendar_event_id),
		externalLink: stringOrNull(rec.external_link),
		// Fathom doesn't natively associate to opportunities — surfaced via a
		// custom property `opportunity_external_id` in the EAV bag. The sink
		// best-effort-resolves this to a local FK.
		opportunityExternalId: stringOrNull(props["opportunity_external_id"]),
	};
}

// Re-export so tests + future TranscriptMapper extraction can introspect.
export { FATHOM_UNSTABLE_FIELDS };
