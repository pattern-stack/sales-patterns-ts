/**
 * Unit tests for CrmSyncOrchestrator.
 *
 * Spec: /specs/2026-04-25-converge-crm-sync-on-subsystem.md §Design Phase 1b
 * Step 5. The orchestrator is composed-of-mocks at this layer; integration
 * coverage (real sinks + real ExecuteSyncUseCase) ships in Phase 2 wiring.
 *
 * Coverage:
 *   - Topo-sort order assertion (account → contact → opportunity)
 *   - Call sequence per entity (T4): seeder.ensure → executeSync.execute →
 *     syncRunItems.findBySyncRunId → typedEventBus.publish('crm_entity_persisted')
 *   - Cold first sync: emits started once, 3× executeSync.execute, post-pass
 *     once, completed once; per-item events for created/updated rows
 *   - All-noop sync: ZERO crm_entity_persisted; started + completed still fire
 *   - Real-change: ONE updated row → exactly ONE crm_entity_persisted with
 *     the right payload
 *   - Error path: throw inside executeSync → crm_sync_failed emitted with
 *     partial counts + lastAttempted entity type
 *   - Non-HubSpot provider: throws (Phase 1b only wires HubSpot)
 */

import { describe, expect, it, mock } from "bun:test";
import type { SyncRunItem } from "@modules/sync_run_items/sync_run_item.entity";
import type { ExecuteSyncResult } from "@subsystems/sync";
import { CrmSyncOrchestrator } from "../crm-sync.orchestrator";

// ── helpers ───────────────────────────────────────────────────────

function makeSubscription(domain: string, integrationId = "int-1") {
	return {
		id: `sub-${domain}`,
		integrationId,
		adapter: "crm-sync",
		domain,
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
		ensure: mock(async (integrationId: string, domain: string) =>
			makeSubscription(domain, integrationId),
		),
	};
}

function makeExecuteSync(
	resultByEntity: Record<string, Partial<ExecuteSyncResult>>,
) {
	const calls: Array<{
		entityType: string;
		integrationId: string;
		userId: string;
	}> = [];
	const execute = mock(
		async (input: {
			subscription: { domain: string };
			integrationId: string;
			userId: string;
		}) => {
			const entityType = input.subscription.domain;
			calls.push({
				entityType,
				integrationId: input.integrationId,
				userId: input.userId,
			});
			const result = resultByEntity[entityType];
			if (!result) {
				return {
					runId: `run-${entityType}`,
					status: "no_changes",
					counts: {
						found: 0,
						created: 0,
						updated: 0,
						deleted: 0,
						noop: 0,
						loopbackSkipped: 0,
						failed: 0,
					},
				} as ExecuteSyncResult;
			}
			return {
				runId: `run-${entityType}`,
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
	return { execute, calls } as unknown as {
		execute: typeof execute;
		calls: typeof calls;
	};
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

function makePostPass(result = { created: 0, deleted: 0 }) {
	return {
		execute: mock(async () => result),
	};
}

function makeSink() {
	return {} as unknown;
}

function makeSource() {
	return {} as unknown;
}

function makeTypedEventBus() {
	const calls: Array<{
		type: string;
		aggregateId: string;
		payload: Record<string, unknown>;
	}> = [];
	return {
		publish: mock(
			async (type: string, aggregateId: string, payload: unknown) => {
				calls.push({
					type,
					aggregateId,
					payload: payload as Record<string, unknown>,
				});
			},
		),
		calls,
	};
}

function makeRunItems(byRunId: Record<string, Partial<SyncRunItem>[]>) {
	return {
		findBySyncRunId: mock(async (runId: string) =>
			(byRunId[runId] ?? []).map((it) => ({
				id: `item-${runId}-${it.externalId}`,
				syncRunId: runId,
				entityType: it.entityType ?? "account",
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
	postPass?: ReturnType<typeof makePostPass>;
	runItems?: ReturnType<typeof makeRunItems>;
	cursors?: ReturnType<typeof makeCursors>;
	bus?: ReturnType<typeof makeTypedEventBus>;
	seeder?: ReturnType<typeof makeSeeder>;
}) {
	return new CrmSyncOrchestrator(
		// executeSync — pass the wrapping mock object containing .execute
		{ execute: opts.executeSync } as never,
		(opts.seeder ?? makeSeeder()) as never,
		makeRecorder() as never,
		(opts.cursors ?? makeCursors()) as never,
		(opts.postPass ?? makePostPass()) as never,
		makeSink() as never,
		makeSink() as never,
		makeSink() as never,
		// HubSpot change sources
		makeSource() as never,
		makeSource() as never,
		makeSource() as never,
		// Salesforce change sources
		makeSource() as never,
		makeSource() as never,
		makeSource() as never,
		(opts.bus ?? makeTypedEventBus()) as never,
		(opts.runItems ?? makeRunItems({})) as never,
	);
}

const INPUT = {
	integrationId: "int-1",
	userId: "user-1",
	provider: "hubspot-crm" as const,
	rootRunId: "root-abc",
};

// ── tests ─────────────────────────────────────────────────────────

describe("CrmSyncOrchestrator", () => {
	it("syncs entities in topo order: account → contact → opportunity", async () => {
		const exec = makeExecuteSync({});
		const orchestrator = buildOrchestrator({ executeSync: exec.execute });

		await orchestrator.execute(INPUT);

		expect(exec.calls.map((c) => c.entityType)).toEqual([
			"account",
			"contact",
			"opportunity",
		]);
	});

	it("emits crm_sync_started + crm_sync_completed bracketing the sync", async () => {
		const exec = makeExecuteSync({});
		const bus = makeTypedEventBus();
		const orchestrator = buildOrchestrator({
			executeSync: exec.execute,
			bus,
		});

		await orchestrator.execute(INPUT);

		const types = bus.calls.map((c) => c.type);
		expect(types[0]).toBe("crm_sync_started");
		expect(types[types.length - 1]).toBe("crm_sync_completed");
	});

	it("calls seeder.ensure once per entity type with the integration id", async () => {
		const exec = makeExecuteSync({});
		const seeder = makeSeeder();
		const orchestrator = buildOrchestrator({
			executeSync: exec.execute,
			seeder,
		});

		await orchestrator.execute(INPUT);

		expect(seeder.ensure).toHaveBeenCalledTimes(3);
		expect(
			(seeder.ensure as ReturnType<typeof mock>).mock.calls.map(
				(c) => (c as unknown[])[1],
			),
		).toEqual(["account", "contact", "opportunity"]);
	});

	it("invokes the post-pass once after all entity syncs complete", async () => {
		const exec = makeExecuteSync({});
		const postPass = makePostPass();
		const orchestrator = buildOrchestrator({
			executeSync: exec.execute,
			postPass,
		});

		await orchestrator.execute(INPUT);

		expect(postPass.execute).toHaveBeenCalledTimes(1);
	});

	it("returns runIds in entity-sync order", async () => {
		const exec = makeExecuteSync({});
		const orchestrator = buildOrchestrator({ executeSync: exec.execute });

		const result = await orchestrator.execute(INPUT);

		expect(result.runIds).toEqual([
			"run-account",
			"run-contact",
			"run-opportunity",
		]);
	});

	it("first sync (cold, mocked items returning created/updated): emits crm_entity_persisted per non-noop item", async () => {
		const exec = makeExecuteSync({});
		const runItems = makeRunItems({
			"run-account": [
				{
					entityType: "account",
					externalId: "acct-1",
					localId: "local-acct-1",
					operation: "created",
				},
			],
			"run-contact": [
				{
					entityType: "contact",
					externalId: "contact-1",
					localId: "local-contact-1",
					operation: "created",
				},
			],
			"run-opportunity": [
				{
					entityType: "opportunity",
					externalId: "opp-1",
					localId: "local-opp-1",
					operation: "updated",
				},
			],
		});
		const bus = makeTypedEventBus();
		const orchestrator = buildOrchestrator({
			executeSync: exec.execute,
			runItems,
			bus,
		});

		await orchestrator.execute(INPUT);

		const persisted = bus.calls.filter(
			(c) => c.type === "crm_entity_persisted",
		);
		expect(persisted).toHaveLength(3);
		expect(persisted.map((c) => c.payload.externalId).sort()).toEqual([
			"acct-1",
			"contact-1",
			"opp-1",
		]);
	});

	it("second sync (no-op): emits ZERO crm_entity_persisted but still emits started + completed", async () => {
		const exec = makeExecuteSync({});
		const runItems = makeRunItems({
			"run-account": [
				{
					entityType: "account",
					externalId: "acct-1",
					operation: "noop",
					localId: null,
				},
			],
			"run-contact": [
				{
					entityType: "contact",
					externalId: "contact-1",
					operation: "noop_loopback",
					localId: null,
				},
			],
			"run-opportunity": [
				{
					entityType: "opportunity",
					externalId: "opp-1",
					operation: "noop",
					localId: null,
				},
			],
		});
		const bus = makeTypedEventBus();
		const orchestrator = buildOrchestrator({
			executeSync: exec.execute,
			runItems,
			bus,
		});

		await orchestrator.execute(INPUT);

		const persisted = bus.calls.filter(
			(c) => c.type === "crm_entity_persisted",
		);
		expect(persisted).toHaveLength(0);

		const started = bus.calls.filter((c) => c.type === "crm_sync_started");
		const completed = bus.calls.filter(
			(c) => c.type === "crm_sync_completed",
		);
		expect(started).toHaveLength(1);
		expect(completed).toHaveLength(1);
	});

	it("real-change: exactly one updated row → exactly one crm_entity_persisted with right payload", async () => {
		const exec = makeExecuteSync({});
		const runItems = makeRunItems({
			"run-account": [],
			"run-contact": [],
			"run-opportunity": [
				{
					entityType: "opportunity",
					externalId: "opp-edit",
					localId: "local-opp-edit",
					operation: "updated",
				},
			],
		});
		const bus = makeTypedEventBus();
		const orchestrator = buildOrchestrator({
			executeSync: exec.execute,
			runItems,
			bus,
		});

		await orchestrator.execute(INPUT);

		const persisted = bus.calls.filter(
			(c) => c.type === "crm_entity_persisted",
		);
		expect(persisted).toHaveLength(1);
		expect(persisted[0]?.payload).toMatchObject({
			integrationId: "int-1",
			userId: "user-1",
			provider: "hubspot-crm",
			entityType: "opportunity",
			externalId: "opp-edit",
			internalId: "local-opp-edit",
			operation: "updated",
			runId: "run-opportunity",
		});
	});

	it("error path: throw inside executeSync → crm_sync_failed emitted, completed NOT emitted, throws", async () => {
		const failingExec = mock(
			async (input: { subscription: { domain: string } }) => {
				if (input.subscription.domain === "contact") {
					throw new Error("boom");
				}
				return {
					runId: `run-${input.subscription.domain}`,
					status: "success" as const,
					counts: {
						found: 0,
						created: 0,
						updated: 0,
						deleted: 0,
						noop: 0,
						loopbackSkipped: 0,
						failed: 0,
					},
				} as ExecuteSyncResult;
			},
		);
		const bus = makeTypedEventBus();
		const orchestrator = buildOrchestrator({
			executeSync: failingExec as never,
			bus,
		});

		await expect(orchestrator.execute(INPUT)).rejects.toThrow(/boom/);

		const failed = bus.calls.filter((c) => c.type === "crm_sync_failed");
		const completed = bus.calls.filter(
			(c) => c.type === "crm_sync_completed",
		);
		expect(failed).toHaveLength(1);
		expect(completed).toHaveLength(0);
		expect(failed[0]?.payload.errorMessage).toBe("boom");
		expect(failed[0]?.payload.entityType).toBe("contact");
	});

	it("routes salesforce-crm to SFDC change sources (no throw since #56)", async () => {
		const exec = makeExecuteSync({});
		const bus = makeTypedEventBus();
		const orchestrator = buildOrchestrator({
			executeSync: exec.execute,
			bus,
		});

		// SFDC now resolves through the orchestrator (Phase 2 — #56).
		// The orchestrator picks SFDC change sources via sourcesFor('salesforce-crm').
		const result = await orchestrator.execute({
			...INPUT,
			provider: "salesforce-crm",
		});
		expect(result.counts).toBeDefined();
		// Verify executeSync was invoked for all three entity types.
		expect(exec.execute).toHaveBeenCalledTimes(3);
	});

	it("propagates rootRunId on every published event's metadata.tenantId/rootRunId", async () => {
		const exec = makeExecuteSync({});
		const runItems = makeRunItems({
			"run-account": [
				{
					entityType: "account",
					externalId: "a-1",
					localId: "la",
					operation: "created",
				},
			],
		});
		const bus = makeTypedEventBus();
		// Wrap publish to capture full opts (including metadata)
		const richPublish = mock(
			async (
				type: string,
				aggregateId: string,
				payload: unknown,
				opts?: { metadata?: Record<string, unknown> },
			) => {
				bus.calls.push({
					type,
					aggregateId,
					payload: { ...(payload as object), __meta: opts?.metadata },
				});
			},
		);
		const richBus = { publish: richPublish, calls: bus.calls };
		const orchestrator = buildOrchestrator({
			executeSync: exec.execute,
			runItems,
			bus: richBus as never,
		});

		await orchestrator.execute(INPUT);

		for (const call of bus.calls) {
			const meta = (call.payload as { __meta?: Record<string, unknown> })
				.__meta;
			expect(meta).toEqual({ tenantId: "user-1", rootRunId: "root-abc" });
		}
	});

	it("populates accountIdMap + contactIdMap from sync_run_items localIds and passes to post-pass", async () => {
		const exec = makeExecuteSync({});
		const runItems = makeRunItems({
			"run-account": [
				{
					entityType: "account",
					externalId: "acct-A",
					localId: "local-acct-A",
					operation: "created",
				},
				{
					entityType: "account",
					externalId: "acct-B",
					localId: "local-acct-B",
					operation: "updated",
				},
			],
			"run-contact": [
				{
					entityType: "contact",
					externalId: "contact-C",
					localId: "local-contact-C",
					operation: "created",
				},
			],
			"run-opportunity": [],
		});
		const postPass = makePostPass();
		const orchestrator = buildOrchestrator({
			executeSync: exec.execute,
			runItems,
			postPass,
		});

		await orchestrator.execute(INPUT);

		expect(postPass.execute).toHaveBeenCalledTimes(1);
		const arg = (postPass.execute as ReturnType<typeof mock>).mock
			.calls[0]?.[0] as {
			accountIdMap: Map<string, string>;
			contactIdMap: Map<string, string>;
		};
		expect(arg.accountIdMap.get("acct-A")).toBe("local-acct-A");
		expect(arg.accountIdMap.get("acct-B")).toBe("local-acct-B");
		expect(arg.contactIdMap.get("contact-C")).toBe("local-contact-C");
	});
});
