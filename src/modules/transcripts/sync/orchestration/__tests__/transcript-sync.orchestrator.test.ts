/**
 * Unit tests for TranscriptSyncOrchestrator.
 *
 * Mirror of `crm-sync.orchestrator.test.ts` reduced to the single-entity
 * shape — no topo-sort, no association post-pass.
 *
 * Coverage:
 *   - Single-entity sync: seeder.ensure → executeSync → readBack →
 *     publishSafe('transcript_persisted')
 *   - Cold first sync: emits started + per-record persisted + completed
 *   - All-noop sync: ZERO transcript_persisted; started + completed still fire
 *   - Real-change: ONE updated row → exactly ONE transcript_persisted with payload
 *   - Error path: throw inside executeSync → transcript_sync_failed emitted, throws
 *   - rootRunId propagated on every event metadata
 *   - publishSafe swallows registry-missing errors but propagates real ones
 */

import { describe, expect, it, mock } from "bun:test";
import type { ExecuteSyncResult } from "@subsystems/sync";
import type { SyncRunItem } from "@modules/sync_run_items/sync_run_item.entity";
import { TranscriptSyncOrchestrator } from "../transcript-sync.orchestrator";

function makeSubscription(integrationId = "int-1") {
	return {
		id: "sub-transcript",
		integrationId,
		adapter: "transcript-sync",
		domain: "transcript",
		externalRef: null,
		enabled: true,
		config: null,
		cursor: null,
		lastSyncAt: null,
		createdAt: new Date(),
		updatedAt: new Date(),
	};
}

function makeSeeder() {
	return {
		ensure: mock(async (integrationId: string) =>
			makeSubscription(integrationId),
		),
	};
}

function makeExecuteSync(result?: Partial<ExecuteSyncResult>) {
	const calls: Array<{ integrationId: string; userId: string }> = [];
	const execute = mock(
		async (input: {
			subscription: { domain: string };
			integrationId: string;
			userId: string;
		}) => {
			calls.push({
				integrationId: input.integrationId,
				userId: input.userId,
			});
			return {
				runId: "run-tx",
				status: "success",
				counts: {
					found: 0,
					created: 0,
					updated: 0,
					deleted: 0,
					noop: 0,
					loopbackSkipped: 0,
					failed: 0,
				},
				...result,
			} as ExecuteSyncResult;
		},
	);
	return { execute, calls };
}

function makeRecorder() {
	return {} as unknown;
}

function makeCursors(initial: Record<string, unknown> = {}) {
	const store = new Map<string, unknown>(Object.entries(initial));
	return {
		get: mock(async (id: string) => store.get(id) ?? null),
		put: mock(async (id: string, c: unknown) => {
			store.set(id, c);
		}),
	};
}

function makeSink() {
	return {} as unknown;
}
function makeSource() {
	return {} as unknown;
}

interface BusCall {
	type: string;
	aggregateId: string;
	payload: Record<string, unknown>;
	metadata?: Record<string, unknown>;
}

function makeTypedEventBus(opts: { failOn?: string } = {}) {
	const calls: BusCall[] = [];
	return {
		publish: mock(
			async (
				type: string,
				aggregateId: string,
				payload: unknown,
				options?: { metadata?: Record<string, unknown> },
			) => {
				if (opts.failOn === type) {
					throw new Error(`No registry entry for event type '${type}'`);
				}
				calls.push({
					type,
					aggregateId,
					payload: payload as Record<string, unknown>,
					metadata: options?.metadata,
				});
			},
		),
		calls,
	};
}

function makeRunItems(items: Partial<SyncRunItem>[]) {
	return {
		findBySyncRunId: mock(async (runId: string) =>
			items.map((it, i) => ({
				id: `item-${runId}-${i}`,
				syncRunId: runId,
				entityType: it.entityType ?? "transcript",
				externalId: it.externalId ?? "x",
				localId: it.localId ?? null,
				operation: it.operation ?? "noop",
				status: "success",
				changedFields: it.changedFields ?? {},
				title: null,
				error: null,
				createdAt: new Date(),
			})),
		),
	};
}

function buildOrchestrator(opts: {
	executeSync: ReturnType<typeof makeExecuteSync>["execute"] & object;
	runItems?: ReturnType<typeof makeRunItems>;
	cursors?: ReturnType<typeof makeCursors>;
	bus?: ReturnType<typeof makeTypedEventBus>;
	seeder?: ReturnType<typeof makeSeeder>;
}) {
	return new TranscriptSyncOrchestrator(
		{ execute: opts.executeSync } as never,
		(opts.seeder ?? makeSeeder()) as never,
		makeRecorder() as never,
		(opts.cursors ?? makeCursors()) as never,
		makeSink() as never,
		makeSource() as never,
		(opts.bus ?? makeTypedEventBus()) as never,
		(opts.runItems ?? makeRunItems([])) as never,
	);
}

const INPUT = {
	integrationId: "int-1",
	userId: "user-1",
	provider: "fathom-mock-transcript" as const,
	rootRunId: "root-abc",
};

describe("TranscriptSyncOrchestrator", () => {
	it("emits transcript_sync_started + transcript_sync_completed bracketing the sync", async () => {
		const exec = makeExecuteSync();
		const bus = makeTypedEventBus();
		const orchestrator = buildOrchestrator({ executeSync: exec.execute, bus });

		await orchestrator.execute(INPUT);

		const types = bus.calls.map((c) => c.type);
		expect(types[0]).toBe("transcript_sync_started");
		expect(types[types.length - 1]).toBe("transcript_sync_completed");
	});

	it("calls seeder.ensure exactly once with the integration id", async () => {
		const exec = makeExecuteSync();
		const seeder = makeSeeder();
		const orchestrator = buildOrchestrator({
			executeSync: exec.execute,
			seeder,
		});

		await orchestrator.execute(INPUT);

		expect(seeder.ensure).toHaveBeenCalledTimes(1);
		expect((seeder.ensure as ReturnType<typeof mock>).mock.calls[0]?.[0]).toBe(
			"int-1",
		);
	});

	it("invokes executeSync.execute exactly once per orchestrate call", async () => {
		const exec = makeExecuteSync();
		const orchestrator = buildOrchestrator({ executeSync: exec.execute });
		await orchestrator.execute(INPUT);
		expect(exec.calls).toHaveLength(1);
	});

	it("returns runId + cursor + counts from executeSync result", async () => {
		const exec = makeExecuteSync({
			runId: "run-explicit",
			counts: {
				found: 3,
				created: 2,
				updated: 1,
				deleted: 0,
				noop: 0,
				loopbackSkipped: 0,
				failed: 0,
			},
		});
		const cursors = makeCursors({ "sub-transcript": { recordedAtSince: "2026-04-25" } });
		const orchestrator = buildOrchestrator({
			executeSync: exec.execute,
			cursors,
		});

		const result = await orchestrator.execute(INPUT);

		expect(result.runId).toBe("run-explicit");
		expect(result.counts.created).toBe(2);
		expect(result.counts.updated).toBe(1);
		expect(result.cursor).toEqual({ recordedAtSince: "2026-04-25" });
	});

	it("cold first sync (created/updated rows): emits transcript_persisted per non-noop item", async () => {
		const exec = makeExecuteSync();
		const runItems = makeRunItems([
			{
				entityType: "transcript",
				externalId: "tx-1",
				localId: "local-tx-1",
				operation: "created",
			},
			{
				entityType: "transcript",
				externalId: "tx-2",
				localId: "local-tx-2",
				operation: "updated",
			},
		]);
		const bus = makeTypedEventBus();
		const orchestrator = buildOrchestrator({
			executeSync: exec.execute,
			runItems,
			bus,
		});

		await orchestrator.execute(INPUT);

		const persisted = bus.calls.filter(
			(c) => c.type === "transcript_persisted",
		);
		expect(persisted).toHaveLength(2);
		expect(persisted.map((c) => c.payload["externalId"]).sort()).toEqual([
			"tx-1",
			"tx-2",
		]);
	});

	it("all-noop sync: emits ZERO transcript_persisted but still emits started + completed", async () => {
		const exec = makeExecuteSync();
		const runItems = makeRunItems([
			{
				entityType: "transcript",
				externalId: "tx-1",
				operation: "noop",
				localId: null,
			},
		]);
		const bus = makeTypedEventBus();
		const orchestrator = buildOrchestrator({
			executeSync: exec.execute,
			runItems,
			bus,
		});

		await orchestrator.execute(INPUT);

		expect(bus.calls.filter((c) => c.type === "transcript_persisted")).toHaveLength(0);
		expect(bus.calls.filter((c) => c.type === "transcript_sync_started")).toHaveLength(1);
		expect(bus.calls.filter((c) => c.type === "transcript_sync_completed")).toHaveLength(1);
	});

	it("real-change: exactly one updated row → exactly one transcript_persisted with right payload", async () => {
		const exec = makeExecuteSync();
		const runItems = makeRunItems([
			{
				entityType: "transcript",
				externalId: "tx-edit",
				localId: "local-tx-edit",
				operation: "updated",
			},
		]);
		const bus = makeTypedEventBus();
		const orchestrator = buildOrchestrator({
			executeSync: exec.execute,
			runItems,
			bus,
		});

		await orchestrator.execute(INPUT);

		const persisted = bus.calls.filter(
			(c) => c.type === "transcript_persisted",
		);
		expect(persisted).toHaveLength(1);
		expect(persisted[0]?.payload).toMatchObject({
			integrationId: "int-1",
			userId: "user-1",
			provider: "fathom-mock-transcript",
			entityType: "transcript",
			externalId: "tx-edit",
			internalId: "local-tx-edit",
			operation: "updated",
			runId: "run-tx",
		});
	});

	it("error path: executeSync throws → transcript_sync_failed emitted, completed NOT emitted, throws", async () => {
		const failingExec = mock(async () => {
			throw new Error("boom");
		});
		const bus = makeTypedEventBus();
		const orchestrator = buildOrchestrator({
			executeSync: failingExec as never,
			bus,
		});

		await expect(orchestrator.execute(INPUT)).rejects.toThrow(/boom/);

		const failed = bus.calls.filter(
			(c) => c.type === "transcript_sync_failed",
		);
		const completed = bus.calls.filter(
			(c) => c.type === "transcript_sync_completed",
		);
		expect(failed).toHaveLength(1);
		expect(completed).toHaveLength(0);
		expect(failed[0]?.payload["errorMessage"]).toBe("boom");
	});

	it("propagates rootRunId on every published event's metadata", async () => {
		const exec = makeExecuteSync();
		const runItems = makeRunItems([
			{
				entityType: "transcript",
				externalId: "tx-1",
				localId: "lt",
				operation: "created",
			},
		]);
		const bus = makeTypedEventBus();
		const orchestrator = buildOrchestrator({
			executeSync: exec.execute,
			runItems,
			bus,
		});

		await orchestrator.execute(INPUT);

		for (const call of bus.calls) {
			expect(call.metadata).toEqual({
				tenantId: "user-1",
				rootRunId: "root-abc",
			});
		}
	});

	it("publishSafe swallows 'No registry entry' errors so unregistered events don't break sync", async () => {
		const exec = makeExecuteSync();
		const bus = makeTypedEventBus({ failOn: "transcript_sync_started" });
		const orchestrator = buildOrchestrator({
			executeSync: exec.execute,
			bus,
		});

		// Should NOT throw — orchestrator survives the registry gap.
		await expect(orchestrator.execute(INPUT)).resolves.toBeDefined();
	});
});
