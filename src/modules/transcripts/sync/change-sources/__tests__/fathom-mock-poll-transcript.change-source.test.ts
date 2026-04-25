/**
 * Unit tests for FathomMockPollTranscriptChangeSource.
 *
 * Mirrors `hubspot-poll-account.change-source.test.ts` minus the loopback
 * fingerprint pre-filter (transcript demo is one-way ingest — no loopback
 * surface to exercise).
 *
 * Coverage:
 *   - label is `'fathom-mock-poll-transcript'`
 *   - listChanges yields one Change<CanonicalTranscript> per adapter record
 *   - cursor advance: each yielded Change carries `{ recordedAtSince: ISO }`
 *   - source: 'poll' on every yield
 *   - operation: 'updated' on every yield (sink reconciles created vs updated)
 *   - cursor pass-through: when subscription has stored cursor, adapter is
 *     invoked with the parsed Date as `since`
 */

import { describe, expect, it, mock } from "bun:test";
import type { CanonicalTranscript } from "@integrations/canonical/transcript/canonical-transcript";
import type { ITranscriptPort } from "@integrations/ports/transcript-port";
import type { SyncSubscription } from "@modules/sync_subscriptions/sync_subscription.entity";
import { FathomMockPollTranscriptChangeSource } from "../fathom-mock-poll-transcript.change-source";

function makeRecord(
	overrides: Partial<CanonicalTranscript> = {},
): CanonicalTranscript {
	return {
		type: "transcript",
		externalId: "ext-1",
		lastModifiedAt: new Date("2026-04-25T10:00:00Z"),
		fields: {},
		providerMetadata: {},
		source: "fathom-mock",
		title: "Demo call",
		occurredAt: new Date("2026-04-25T10:00:00Z"),
		durationSeconds: null,
		creatorName: null,
		creatorEmail: null,
		attendees: [],
		transcript: null,
		segments: null,
		summary: null,
		actionItems: null,
		calendarEventId: null,
		externalLink: null,
		opportunityExternalId: null,
		...overrides,
	};
}

function makeAdapter(records: CanonicalTranscript[]): ITranscriptPort {
	return {
		providerKey: "fathom-mock",
		listChanges: mock(async () => ({ records, nextCursor: null })),
	};
}

function makeSubscription(
	overrides: Partial<SyncSubscription> = {},
): SyncSubscription {
	return {
		id: "sub-1",
		integrationId: "int-1",
		adapter: "transcript-sync",
		domain: "transcript",
		externalRef: null,
		enabled: true,
		config: null,
		cursor: null,
		lastSyncAt: null,
		createdAt: new Date(),
		updatedAt: new Date(),
		...overrides,
	} as SyncSubscription;
}

describe("FathomMockPollTranscriptChangeSource", () => {
	it("has label 'fathom-mock-poll-transcript'", () => {
		const source = new FathomMockPollTranscriptChangeSource(makeAdapter([]));
		expect(source.label).toBe("fathom-mock-poll-transcript");
	});

	it("yields one Change per adapter record", async () => {
		const records = [
			makeRecord({ externalId: "a" }),
			makeRecord({ externalId: "b" }),
		];
		const source = new FathomMockPollTranscriptChangeSource(
			makeAdapter(records),
		);
		const out = await Array.fromAsync(source.listChanges(makeSubscription()));
		expect(out).toHaveLength(2);
		expect(out.map((c) => c.externalId).sort()).toEqual(["a", "b"]);
	});

	it("every yielded Change has source='poll' and operation='updated'", async () => {
		const records = [makeRecord()];
		const source = new FathomMockPollTranscriptChangeSource(
			makeAdapter(records),
		);
		const out = await Array.fromAsync(source.listChanges(makeSubscription()));
		for (const c of out) {
			expect(c.source).toBe("poll");
			expect(c.operation).toBe("updated");
		}
	});

	it("each yielded Change carries cursor={recordedAtSince: ISO} from record.occurredAt", async () => {
		const occurred = new Date("2026-04-25T15:30:00Z");
		const records = [makeRecord({ occurredAt: occurred })];
		const source = new FathomMockPollTranscriptChangeSource(
			makeAdapter(records),
		);
		const out = await Array.fromAsync(source.listChanges(makeSubscription()));
		expect((out[0]?.cursor as { recordedAtSince: string }).recordedAtSince).toBe(
			occurred.toISOString(),
		);
	});

	it("passes parsed cursor.recordedAtSince through to adapter as `since`", async () => {
		const adapter = makeAdapter([]);
		const source = new FathomMockPollTranscriptChangeSource(adapter);
		const sub = makeSubscription({
			cursor: { recordedAtSince: "2026-04-20T00:00:00Z" } as unknown as
				| Record<string, unknown>
				| null,
		});
		await Array.fromAsync(source.listChanges(sub));
		const call = (adapter.listChanges as ReturnType<typeof mock>).mock
			.calls[0]?.[0] as { since: Date | null };
		expect(call.since).toBeInstanceOf(Date);
		expect(call.since?.toISOString()).toBe("2026-04-20T00:00:00.000Z");
	});

	it("passes since=null when subscription has no stored cursor", async () => {
		const adapter = makeAdapter([]);
		const source = new FathomMockPollTranscriptChangeSource(adapter);
		await Array.fromAsync(source.listChanges(makeSubscription()));
		const call = (adapter.listChanges as ReturnType<typeof mock>).mock
			.calls[0]?.[0] as { since: Date | null };
		expect(call.since).toBeNull();
	});
});
