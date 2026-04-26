/**
 * Unit tests for HubSpotOpportunityPollFetchFactory.
 *
 * Tests the `PollFetchCallback<HubSpotOpportunityRecord>` returned by
 * `factory.build()` — the adapter-side half of the config-driven
 * change-source split (Phase 2, feat/59-config-driven-change-sources).
 *
 * Behaviors tested:
 *   - callback yields a record per opportunity with `external_id` added
 *   - callback yields cursor `{ lastModifiedAt }` advancing per record
 *   - auth is resolved via withAuthRetry (mocked via HubSpotAuthStrategy)
 *   - integration is looked up from the subscription's integrationId
 *   - missing integration throws a descriptive error
 *   - empty adapter result → empty iterator, no errors
 *   - `external_id` equals `externalId` (snake_case alias for PollChangeSource)
 */

import { describe, expect, it, mock } from "bun:test";
import type { CanonicalOpportunity } from "@integrations/canonical/crm/canonical-opportunity";
import type { SyncSubscription } from "@modules/sync_subscriptions/sync_subscription.entity";
import { HubSpotOpportunityPollFetchFactory } from "../hubspot-opportunity-poll-fetch";

function makeAuth() {
	return {
		resolve: mock(async () => ({ accessToken: "tok" })),
	};
}

function makeAdapter(records: CanonicalOpportunity[]) {
	return {
		sync: mock(async () => ({
			records,
			cursor: {},
			hasMore: false,
		})),
	};
}

function makeIntegrations(userId = "user-1") {
	return {
		findById: mock(async () => ({ id: "int-1", userId })),
	};
}

function makeOpportunity(overrides: Partial<CanonicalOpportunity> = {}): CanonicalOpportunity {
	return {
		type: "opportunity",
		externalId: "deal-123",
		lastModifiedAt: new Date("2026-04-26T12:00:00Z"),
		fields: {},
		providerMetadata: {},
		name: "Test Deal",
		stage: "qualification",
		amount: 5000,
		closeDate: null,
		isClosed: false,
		isWon: false,
		ownerExternalId: "owner-1",
		accountExternalId: "acct-1",
		recordTypeExternalId: null,
		pipelineExternalId: "pipeline-1",
		...overrides,
	};
}

/** Minimal PollFetchContext with integrationId on the subscription (as orchestrator passes). */
function makeContext(
	integrationId = "int-1",
	cursor: unknown = null,
): Parameters<ReturnType<HubSpotOpportunityPollFetchFactory["build"]>>[0] {
	const subscription = {
		id: "sub-1",
		domain: "opportunity",
		externalRef: null,
		// Orchestrator passes the full SyncSubscription; callback casts to get integrationId.
		integrationId,
	} as unknown as Parameters<ReturnType<HubSpotOpportunityPollFetchFactory["build"]>>[0]["subscription"];
	return { subscription, cursor, filters: [] };
}

async function collectChanges<T>(
	iterable: AsyncIterable<T>,
): Promise<T[]> {
	const results: T[] = [];
	for await (const item of iterable) {
		results.push(item);
	}
	return results;
}

describe("HubSpotOpportunityPollFetchFactory", () => {
	it("yields one record per opportunity with external_id added", async () => {
		const opp = makeOpportunity({ externalId: "deal-abc" });
		const factory = new HubSpotOpportunityPollFetchFactory(
			makeAuth() as never,
			makeAdapter([opp]) as never,
			makeIntegrations() as never,
		);

		const callback = factory.build();
		const items = await collectChanges(callback(makeContext()));

		expect(items).toHaveLength(1);
		const { record } = items[0]!;
		// Canonical fields preserved
		expect(record.externalId).toBe("deal-abc");
		expect(record.name).toBe("Test Deal");
		// external_id (snake_case) added for PollChangeSource
		expect(record.external_id).toBe("deal-abc");
	});

	it("yields cursor { lastModifiedAt } per record", async () => {
		const opp = makeOpportunity({
			lastModifiedAt: new Date("2026-04-26T15:30:00.000Z"),
		});
		const factory = new HubSpotOpportunityPollFetchFactory(
			makeAuth() as never,
			makeAdapter([opp]) as never,
			makeIntegrations() as never,
		);

		const items = await collectChanges(factory.build()(makeContext()));

		expect(items).toHaveLength(1);
		const cursor = items[0]!.cursor as { lastModifiedAt: string };
		expect(cursor.lastModifiedAt).toBe("2026-04-26T15:30:00.000Z");
	});

	it("yields multiple records in order", async () => {
		const opps = [
			makeOpportunity({ externalId: "deal-1", name: "Deal 1" }),
			makeOpportunity({ externalId: "deal-2", name: "Deal 2" }),
			makeOpportunity({ externalId: "deal-3", name: "Deal 3" }),
		];
		const factory = new HubSpotOpportunityPollFetchFactory(
			makeAuth() as never,
			makeAdapter(opps) as never,
			makeIntegrations() as never,
		);

		const items = await collectChanges(factory.build()(makeContext()));

		expect(items).toHaveLength(3);
		expect(items[0]!.record.externalId).toBe("deal-1");
		expect(items[1]!.record.externalId).toBe("deal-2");
		expect(items[2]!.record.externalId).toBe("deal-3");
	});

	it("produces empty iterator when adapter returns no records", async () => {
		const factory = new HubSpotOpportunityPollFetchFactory(
			makeAuth() as never,
			makeAdapter([]) as never,
			makeIntegrations() as never,
		);

		const items = await collectChanges(factory.build()(makeContext()));

		expect(items).toHaveLength(0);
	});

	it("calls adapter.sync with opportunity entity type and userId", async () => {
		const opp = makeOpportunity();
		const adapter = makeAdapter([opp]);
		const factory = new HubSpotOpportunityPollFetchFactory(
			makeAuth() as never,
			adapter as never,
			makeIntegrations("user-xyz") as never,
		);

		await collectChanges(factory.build()(makeContext("int-1")));

		expect(adapter.sync).toHaveBeenCalledTimes(1);
		const [, entityType, , config] = adapter.sync.mock.calls[0] as unknown as [unknown, string, unknown, { userId: string }];
		expect(entityType).toBe("opportunity");
		expect(config.userId).toBe("user-xyz");
	});

	it("throws when integration is not found", async () => {
		const integrations = {
			findById: mock(async () => null),
		};
		const factory = new HubSpotOpportunityPollFetchFactory(
			makeAuth() as never,
			makeAdapter([]) as never,
			integrations as never,
		);

		await expect(
			collectChanges(factory.build()(makeContext("missing-int"))),
		).rejects.toThrow("integration missing-int not found");
	});

	it("passes prior cursor as watermark when cursor is set", async () => {
		const adapter = makeAdapter([]);
		const factory = new HubSpotOpportunityPollFetchFactory(
			makeAuth() as never,
			adapter as never,
			makeIntegrations() as never,
		);

		const cursor = { lastModifiedAt: "2026-04-25T10:00:00.000Z" };
		await collectChanges(factory.build()(makeContext("int-1", cursor)));

		expect(adapter.sync).toHaveBeenCalledTimes(1);
		const [, , cursorBag] = adapter.sync.mock.calls[0] as unknown as [unknown, unknown, Record<string, unknown>, unknown];
		expect(cursorBag.opportunity).toBe(
			"2026-04-25T10:00:00.000Z",
		);
	});
});
