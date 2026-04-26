import { describe, expect, it, mock } from "bun:test";
import type { SyncSubscription } from "@modules/sync_subscriptions/sync_subscription.entity";
import type { CrmSyncCursor } from '@integrations/ports/crm-types';
import {
	CrmPollStrategyBase,
	type SyncCapableAdapter,
} from "../crm-poll-strategy.base";

// ── test doubles ─────────────────────────────────────────────────────────────

interface FakeCursor {
	fakeTs?: string | undefined;
}

interface FakeRecord {
	externalId: string;
	name: string;
}

type FakeAdapter = SyncCapableAdapter;

/**
 * Concrete subclass used in tests. Overrides `runAdapterSync` to return a
 * stub result — keeps the base tests free of SFDC / HubSpot adapter deps.
 */
class FakePollStrategy extends CrmPollStrategyBase<FakeAdapter, FakeCursor> {
	readonly label = "fake-poll-opportunity";
	protected readonly entityType = "opportunity" as const;
	protected readonly cursorKey = "fakeTs" as const;
	protected readonly adapter: FakeAdapter;

	private readonly syncResult: {
		records: unknown[];
		cursor: CrmSyncCursor;
	};

	constructor(
		adapter: FakeAdapter,
		syncResult: { records: unknown[]; cursor: CrmSyncCursor },
	) {
		super();
		this.adapter = adapter;
		this.syncResult = syncResult;
	}

	protected override async runAdapterSync(
		_integrationId: string,
		_cursorBag: CrmSyncCursor,
	): Promise<{ records: unknown[]; cursor: CrmSyncCursor }> {
		return this.syncResult;
	}
}

function makeSub(
	cursor: Record<string, unknown> | null = null,
): SyncSubscription {
	return {
		id: "sub-1",
		integrationId: "int-1",
		userId: "user-1",
		entityType: "opportunity",
		cursor,
		createdAt: new Date(),
		updatedAt: new Date(),
		deletedAt: null,
	} as unknown as SyncSubscription;
}

function makeAdapter(): FakeAdapter {
	return {
		sync: mock(async () => ({ records: [], cursor: {}, hasMore: false })),
	};
}

// ── tests ─────────────────────────────────────────────────────────────────────

describe("CrmPollStrategyBase", () => {
	it("calls runAdapterSync with empty cursorBag when subscription.cursor is null", async () => {
		const runAdapterSync = mock(async (_id: string, bag: CrmSyncCursor) => ({
			records: [],
			cursor: bag,
		}));

		class SpyStrategy extends FakePollStrategy {
			protected override async runAdapterSync(
				id: string,
				bag: CrmSyncCursor,
			): Promise<{ records: unknown[]; cursor: CrmSyncCursor }> {
				return runAdapterSync(id, bag);
			}
		}

		const strategy = new SpyStrategy(makeAdapter(), {
			records: [],
			cursor: {},
		});
		await Array.fromAsync(strategy.listChanges(makeSub(null), null));

		expect(runAdapterSync).toHaveBeenCalledTimes(1);
		const [, bag] = (runAdapterSync as ReturnType<typeof mock>).mock
			.calls[0] as [string, CrmSyncCursor];
		expect(bag).toEqual({});
	});

	it("builds cursorBag from stored cursor using cursorKey → entityType", async () => {
		const runAdapterSync = mock(async (_id: string, bag: CrmSyncCursor) => ({
			records: [],
			cursor: bag,
		}));

		class SpyStrategy extends FakePollStrategy {
			protected override async runAdapterSync(
				id: string,
				bag: CrmSyncCursor,
			): Promise<{ records: unknown[]; cursor: CrmSyncCursor }> {
				return runAdapterSync(id, bag);
			}
		}

		const stored = "2026-04-18T10:00:00.000Z";
		const strategy = new SpyStrategy(makeAdapter(), {
			records: [],
			cursor: {},
		});
		await Array.fromAsync(strategy.listChanges(makeSub(), { fakeTs: stored }));

		const [, bag] = (runAdapterSync as ReturnType<typeof mock>).mock
			.calls[0] as [string, CrmSyncCursor];
		expect(bag).toEqual({ opportunity: stored });
	});

	it("yields Change with source=poll and operation=updated for each record", async () => {
		const records: FakeRecord[] = [
			{ externalId: "rec-1", name: "Alpha" },
			{ externalId: "rec-2", name: "Beta" },
		];
		const strategy = new FakePollStrategy(makeAdapter(), {
			records,
			cursor: { opportunity: "2026-04-19T00:00:00.000Z" },
		});

		const changes = await Array.fromAsync(strategy.listChanges(makeSub(), null));

		expect(changes).toHaveLength(2);
		for (const change of changes) {
			expect(change.source).toBe("poll");
			expect(change.operation).toBe("updated");
		}
		expect(changes[0].externalId).toBe("rec-1");
		expect(changes[1].externalId).toBe("rec-2");
	});

	it("advances cursor from adapter result when result.cursor[entityType] is present", async () => {
		const newTs = "2026-04-19T12:00:00.000Z";
		const strategy = new FakePollStrategy(makeAdapter(), {
			records: [{ externalId: "r1", name: "X" }],
			cursor: { opportunity: newTs },
		});

		const changes = await Array.fromAsync(
			strategy.listChanges(makeSub(), { fakeTs: "2026-04-18T00:00:00.000Z" }),
		);

		expect(changes[0].cursor).toEqual({ fakeTs: newTs });
	});

	it("falls back to stored cursor when result.cursor[entityType] is undefined", async () => {
		const prior = "2026-04-15T00:00:00.000Z";
		// Adapter returns empty cursor (no entityType slice) — newCursor falls back to stored value.
		const strategyWithRecord = new FakePollStrategy(makeAdapter(), {
			records: [{ externalId: "r1", name: "Y" }],
			cursor: {},
		});

		const changes = await Array.fromAsync(
			strategyWithRecord.listChanges(makeSub(), { fakeTs: prior }),
		);

		// cursor[entityType] is undefined → falls back to stored fakeTs
		expect(changes[0].cursor).toEqual({ fakeTs: prior });
	});
});
