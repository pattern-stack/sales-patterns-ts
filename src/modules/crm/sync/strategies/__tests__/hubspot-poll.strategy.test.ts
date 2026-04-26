import { describe, expect, it, mock } from "bun:test";
import type { SyncSubscription } from "@modules/sync_subscriptions/sync_subscription.entity";
import type { CrmCredentials } from '@integrations/ports/crm.port';
import {
	HubSpotCompanyPollStrategy,
	HubSpotContactPollStrategy,
	HubSpotDealPollStrategy,
} from "../hubspot-poll.strategy";

// ── minimal fakes ────────────────────────────────────────────────

const CREDS: CrmCredentials = { accessToken: "test-tok" };
const FAKE_USER_ID = "user-1";

function makeAuth(creds = CREDS) {
	return { resolve: mock(async () => creds) };
}

function makeAdapter(syncResult: {
	records: unknown[];
	cursor: Record<string, string | undefined>;
	hasMore: boolean;
}) {
	return {
		sync: mock(async () => syncResult),
	};
}

function makeIntegrationService(userId = FAKE_USER_ID) {
	return {
		findById: mock(async () => ({ id: "int-1", userId })),
	};
}

function makeSub(
	integrationId: string,
	cursor: Record<string, unknown> | null = null,
): SyncSubscription {
	return {
		id: "sub-1",
		integrationId,
		userId: "user-1",
		entityType: "opportunity",
		cursor,
		createdAt: new Date(),
		updatedAt: new Date(),
		deletedAt: null,
	} as unknown as SyncSubscription;
}

// ── HubSpotDealPollStrategy ───────────────────────────────────────

describe("HubSpotDealPollStrategy", () => {
	it("yields a Change for each record with operation=updated", async () => {
		const auth = makeAuth();
		const adapter = makeAdapter({
			records: [
				{
					externalId: "deal-1",
					lastModifiedAt: new Date("2026-04-18T10:00:00Z"),
					name: "Deal A",
				},
			],
			cursor: { opportunity: "2026-04-18T10:00:00.000Z" },
			hasMore: false,
		});

		const strategy = new HubSpotDealPollStrategy(
			auth as never,
			adapter as never,
			makeIntegrationService() as never,
		);
		const sub = makeSub("int-42");

		const changes = [];
		for await (const change of strategy.listChanges(sub, null)) {
			changes.push(change);
		}

		expect(changes).toHaveLength(1);
		expect(changes[0].externalId).toBe("deal-1");
		expect(changes[0].operation).toBe("updated");
		expect(changes[0].source).toBe("poll");
	});

	it("advances cursor to result.cursor.opportunity", async () => {
		const auth = makeAuth();
		const adapter = makeAdapter({
			records: [{ externalId: "d1", lastModifiedAt: new Date() }],
			cursor: { opportunity: "2026-04-18T11:00:00.000Z" },
			hasMore: false,
		});

		const strategy = new HubSpotDealPollStrategy(
			auth as never,
			adapter as never,
			makeIntegrationService() as never,
		);
		const sub = makeSub("int-1");

		const changes = [];
		for await (const change of strategy.listChanges(sub, { lastModifiedDate: "2026-04-17T00:00:00.000Z" })) {
			changes.push(change);
		}

		expect(changes[0].cursor).toEqual({
			lastModifiedDate: "2026-04-18T11:00:00.000Z",
		});
	});

	it("preserves prior cursor when result cursor is empty", async () => {
		const auth = makeAuth();
		const adapter = makeAdapter({
			records: [],
			cursor: {},
			hasMore: false,
		});

		const strategy = new HubSpotDealPollStrategy(
			auth as never,
			adapter as never,
			makeIntegrationService() as never,
		);
		const prior = "2026-04-15T00:00:00.000Z";
		const sub = makeSub("int-1");

		const changes = [];
		for await (const change of strategy.listChanges(sub, { lastModifiedDate: prior })) {
			changes.push(change);
		}
		// No records → no cursor emitted, but adapter was called with prior cursor
		expect(changes).toHaveLength(0);
		expect(adapter.sync).toHaveBeenCalledWith(
			CREDS,
			"opportunity",
			{
				opportunity: prior,
			},
			{ userId: FAKE_USER_ID },
		);
	});

	it("calls adapter.sync with entityType=opportunity", async () => {
		const auth = makeAuth();
		const adapter = makeAdapter({
			records: [],
			cursor: {},
			hasMore: false,
		});

		const strategy = new HubSpotDealPollStrategy(
			auth as never,
			adapter as never,
			makeIntegrationService() as never,
		);
		await Array.fromAsync(strategy.listChanges(makeSub("int-99"), null));

		expect(adapter.sync).toHaveBeenCalledTimes(1);
		const [, entityType] = (adapter.sync as ReturnType<typeof mock>).mock
			.calls[0] as [unknown, string, unknown];
		expect(entityType).toBe("opportunity");
	});

	it("resolves credentials via auth.resolve with integrationId", async () => {
		const auth = makeAuth();
		const adapter = makeAdapter({ records: [], cursor: {}, hasMore: false });

		const strategy = new HubSpotDealPollStrategy(
			auth as never,
			adapter as never,
			makeIntegrationService() as never,
		);
		await Array.fromAsync(strategy.listChanges(makeSub("integration-xyz"), null));

		expect(auth.resolve).toHaveBeenCalledWith("integration-xyz");
	});
});

// ── HubSpotCompanyPollStrategy ────────────────────────────────────

describe("HubSpotCompanyPollStrategy", () => {
	it("calls adapter.sync with entityType=account", async () => {
		const auth = makeAuth();
		const adapter = makeAdapter({ records: [], cursor: {}, hasMore: false });

		const strategy = new HubSpotCompanyPollStrategy(
			auth as never,
			adapter as never,
			makeIntegrationService() as never,
		);
		await Array.fromAsync(strategy.listChanges(makeSub("int-1"), null));

		const [, entityType] = (adapter.sync as ReturnType<typeof mock>).mock
			.calls[0] as [unknown, string, unknown];
		expect(entityType).toBe("account");
	});

	it("has label hubspot-poll-account", () => {
		const strategy = new HubSpotCompanyPollStrategy(
			makeAuth() as never,
			makeAdapter({ records: [], cursor: {}, hasMore: false }) as never,
			makeIntegrationService() as never,
		);
		expect(strategy.label).toBe("hubspot-poll-account");
	});
});

// ── HubSpotContactPollStrategy ────────────────────────────────────

describe("HubSpotContactPollStrategy", () => {
	it("calls adapter.sync with entityType=contact", async () => {
		const auth = makeAuth();
		const adapter = makeAdapter({ records: [], cursor: {}, hasMore: false });

		const strategy = new HubSpotContactPollStrategy(
			auth as never,
			adapter as never,
			makeIntegrationService() as never,
		);
		await Array.fromAsync(strategy.listChanges(makeSub("int-1"), null));

		const [, entityType] = (adapter.sync as ReturnType<typeof mock>).mock
			.calls[0] as [unknown, string, unknown];
		expect(entityType).toBe("contact");
	});

	it("has label hubspot-poll-contact", () => {
		const strategy = new HubSpotContactPollStrategy(
			makeAuth() as never,
			makeAdapter({ records: [], cursor: {}, hasMore: false }) as never,
			makeIntegrationService() as never,
		);
		expect(strategy.label).toBe("hubspot-poll-contact");
	});
});
