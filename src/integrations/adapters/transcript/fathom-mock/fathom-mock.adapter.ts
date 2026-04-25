/**
 * FathomMockTranscriptAdapter — stub provider for the sync-subsystem demo.
 *
 * Returns a fixed set of fictional transcripts (no real-person PII per
 * `feedback_no_real_pii_in_seeds`; no real Fathom API calls). Mirrors the
 * v1 production `FathomTranscriptAdapter` shape from
 * `dealbrain/apps/backend/src/infrastructure/integrations/adapters/fathom/transcript/fathom-transcript.adapter.ts`
 * but collapses the 3-call discovery-then-enrichment flow into a single
 * fixture call. A real Fathom integration brings back:
 *   - `enrichOne()` for the per-recording transcript+summary fetch
 *   - `classifyEnrichment()` for PENDING/COMPLETE state transitions
 *   - The `IAuthStrategy` injection + 401-refresh hook (see PR notes —
 *     should be wired through `OAuth2RefreshStrategy` from `@subsystems/auth`
 *     once the demo graduates to a real adapter).
 *
 * `since` is currently ignored — fixtures don't change between calls. A
 * real adapter would page the Fathom API filtered by `created_at >= since`
 * and yield the next high-water mark via `nextCursor`.
 *
 * Re-running `listChanges` returns the SAME records (idempotent) — the
 * orchestrator's `findByExternalId → diff → noop` path keeps the second
 * sync silent, same as CRM. This is the load-bearing assertion the demo
 * proves: the sync subsystem's no-op floor doesn't depend on CRM-specific
 * details.
 */

import { Injectable } from "@nestjs/common";
import type { CanonicalTranscript } from "@integrations/canonical/transcript/canonical-transcript";
import type {
	ITranscriptPort,
	TranscriptProviderCreds,
} from "@integrations/ports/transcript-port";
import {
	type FathomMockTranscript,
	toCanonicalTranscript,
} from "./fathom-mock-mapper";

/**
 * Fixed fictional fixtures. Every detail (participant names, content,
 * recording IDs) is invented — no real Fathom customer recordings, no real
 * exec names per `feedback_no_real_pii_in_seeds`.
 *
 * The fixtures include plausible custom properties on `properties` so the
 * mapper's EAV-bag projection has something to carry through, and the
 * `FATHOM_UNSTABLE_FIELDS` filter has somewhere to demonstrate its hook.
 */
const FIXTURES: readonly FathomMockTranscript[] = [
	{
		recording_id: "fathom-mock-1",
		created_at: "2026-04-20T14:32:00Z",
		recording_start_time: "2026-04-20T14:00:00Z",
		recording_duration_seconds: 1920,
		title: "Discovery call — Meridian renewal",
		external_link: "https://app.fathom.video/calls/fathom-mock-1",
		calendar_event_id: "cal-event-mock-1",
		organizer: { name: "Avery Lin", email: "avery@example.test" },
		calendar_invitees: [
			{ name: "Avery Lin", email: "avery@example.test" },
			{ name: "Casey Park", email: "casey@example.test" },
			{ name: "Jordan Reyes", email: "jordan@meridian.test" },
		],
		transcript_text:
			"Discussion of renewal terms with Meridian. Discovered budget concerns " +
			"around the platform tier. Mentioned competitor pricing. Action items: " +
			"send updated quote, schedule follow-up with procurement next Tuesday.",
		transcript_entries: [
			{
				speaker: "Avery Lin",
				text: "Thanks for joining today, wanted to walk through the renewal terms.",
				start_seconds: 0,
			},
			{
				speaker: "Jordan Reyes",
				text: "Appreciate it. Budget is tighter this year so we need to discuss the platform tier.",
				start_seconds: 12,
			},
		],
		summary:
			"Renewal-cycle discovery. Buyer flagged budget pressure on platform tier; " +
			"competitor pricing came up. Next step: updated quote + procurement call.",
		action_items:
			"- Send updated quote\n- Schedule follow-up with procurement next Tuesday",
		properties: {
			opportunity_external_id: "deal-meridian-renewal",
			sentiment: "positive",
			talk_ratio: 0.42,
		},
	},
	{
		recording_id: "fathom-mock-2",
		created_at: "2026-04-21T16:45:00Z",
		recording_start_time: "2026-04-21T16:00:00Z",
		recording_duration_seconds: 2710,
		title: "Technical deep-dive — Apex integrations",
		external_link: "https://app.fathom.video/calls/fathom-mock-2",
		calendar_event_id: "cal-event-mock-2",
		organizer: { name: "Sam Cole", email: "sam@example.test" },
		calendar_invitees: [
			{ name: "Sam Cole", email: "sam@example.test" },
			{ name: "Riley Tanaka", email: "riley@apex.test" },
		],
		transcript_text:
			"Reviewed Apex's API rate-limit concerns. Walked through retry semantics " +
			"and idempotency keys. Confirmed they need OAuth refresh-token rotation " +
			"before signing. Action: send architecture diagram by Friday.",
		transcript_entries: [
			{
				speaker: "Sam Cole",
				text: "Let's walk through how the retries work end-to-end.",
				start_seconds: 0,
			},
			{
				speaker: "Riley Tanaka",
				text: "Right — biggest thing for us is whether you do refresh-token rotation.",
				start_seconds: 8,
			},
		],
		summary:
			"Technical/architecture review with Apex engineering. Concerns: rate " +
			"limits, retry idempotency, OAuth rotation. Followup: architecture diagram.",
		action_items: "- Send architecture diagram by Friday",
		properties: {
			opportunity_external_id: "deal-apex-expansion",
			sentiment: "neutral",
			talk_ratio: 0.55,
		},
	},
	{
		recording_id: "fathom-mock-3",
		created_at: "2026-04-22T12:01:00Z",
		recording_start_time: "2026-04-22T11:30:00Z",
		recording_duration_seconds: 1820,
		title: "Intro call — prospecting (no opp linked yet)",
		calendar_event_id: "cal-event-mock-3",
		organizer: { name: "Morgan Quinn", email: "morgan@example.test" },
		calendar_invitees: [
			{ name: "Morgan Quinn", email: "morgan@example.test" },
			{ name: "Taylor Singh", email: "taylor@prospect.test" },
		],
		transcript_text:
			"First conversation with prospect. Surveyed pain points: data-quality " +
			"and time-to-insight. Sent overview deck post-call. Next step: schedule " +
			"a demo with their analytics lead.",
		// transcript_entries omitted — exercises the asSegments(undefined)
		// branch and produces null on the canonical.
		summary:
			"Initial outbound call; prospect described data-quality + insight-latency " +
			"pain. Next: demo with their analytics lead.",
		// action_items omitted — exercises the stringOrNull(undefined) branch.
		properties: {
			// Unlinked — exercises the null-FK best-effort path in the sink.
			sentiment: "positive",
			talk_ratio: 0.61,
		},
	},
];

@Injectable()
export class FathomMockTranscriptAdapter implements ITranscriptPort {
	readonly providerKey = "fathom-mock";

	async listChanges(_input: {
		creds: TranscriptProviderCreds;
		since: Date | null;
	}): Promise<{
		records: CanonicalTranscript[];
		nextCursor: Date | null;
	}> {
		const records = FIXTURES.map(toCanonicalTranscript);
		// Highest occurredAt across the batch becomes the high-water cursor.
		const nextCursor = records
			.map((r) => r.occurredAt)
			.reduce<Date | null>(
				(acc, d) => (acc === null || d > acc ? d : acc),
				null,
			);
		return { records, nextCursor };
	}
}
