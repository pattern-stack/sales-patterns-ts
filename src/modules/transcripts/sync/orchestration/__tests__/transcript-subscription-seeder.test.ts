/**
 * Unit tests for TranscriptSubscriptionSeeder.
 *
 * Mirror of `crm-subscription-seeder.test.ts` — same in-memory fake DB,
 * same race-safety + scope-uniqueness coverage. Only the adapter namespace
 * differs (`'transcript-sync'`).
 */

import { describe, expect, it, mock } from "bun:test";
import type { SyncSubscription } from "@modules/sync_subscriptions/sync_subscription.entity";
import type { SyncSubscriptionService } from "@modules/sync_subscriptions/sync_subscription.service";
import { TranscriptSubscriptionSeeder } from "../transcript-subscription-seeder";

type Scope = `${string}|${string}|${string}`;

interface InsertValues {
	integrationId: string;
	adapter: string;
	domain: string;
	externalRef: string | null;
	enabled: boolean;
	cursor: unknown;
}

function key(s: {
	integrationId: string;
	adapter: string;
	domain: string;
}): Scope {
	return `${s.integrationId}|${s.adapter}|${s.domain}`;
}

function buildRow(values: InsertValues): SyncSubscription {
	return {
		id: `sub-${key(values)}`,
		integrationId: values.integrationId,
		adapter: values.adapter,
		domain: values.domain,
		externalRef: values.externalRef,
		enabled: values.enabled,
		config: null,
		cursor: values.cursor ?? null,
		lastSyncAt: null,
		createdAt: new Date("2026-04-25T00:00:00Z"),
		updatedAt: new Date("2026-04-25T00:00:00Z"),
	} as SyncSubscription;
}

function makeFakeDb() {
	const store = new Map<Scope, SyncSubscription>();
	const db = {
		insert: mock(() => ({
			values: (vals: InsertValues) => ({
				onConflictDoNothing: () => ({
					returning: async () => {
						const k = key(vals);
						if (store.has(k)) return [];
						const row = buildRow(vals);
						store.set(k, row);
						return [row];
					},
				}),
			}),
		})),
	};
	const subscriptions: Pick<
		SyncSubscriptionService,
		"findByIntegrationIdAndAdapterAndDomain"
	> = {
		findByIntegrationIdAndAdapterAndDomain: mock(
			async (integrationId: string, adapter: string, domain: string) => {
				const k = `${integrationId}|${adapter}|${domain}` as Scope;
				const row = store.get(k);
				return row ? [row] : [];
			},
		),
	};
	return { db, subscriptions, store };
}

function makeSeeder(opts: ReturnType<typeof makeFakeDb>) {
	return new TranscriptSubscriptionSeeder(
		opts.db as never,
		opts.subscriptions as SyncSubscriptionService,
	);
}

describe("TranscriptSubscriptionSeeder", () => {
	it("creates a row with adapter='transcript-sync', domain='transcript' on first call", async () => {
		const fake = makeFakeDb();
		const seeder = makeSeeder(fake);

		const row = await seeder.ensure("int-1");
		expect(row).not.toBeNull();
		expect(row.adapter).toBe("transcript-sync");
		expect(row.domain).toBe("transcript");
		expect(row.integrationId).toBe("int-1");
		expect(row.cursor).toBeNull();
		expect(row.enabled).toBe(true);
		expect(fake.store.size).toBe(1);
	});

	it("returns the existing row on second call (no second INSERT)", async () => {
		const fake = makeFakeDb();
		const seeder = makeSeeder(fake);

		const first = await seeder.ensure("int-1");
		const second = await seeder.ensure("int-1");
		expect(second.id).toBe(first.id);
		expect(fake.store.size).toBe(1);
		expect(
			fake.subscriptions.findByIntegrationIdAndAdapterAndDomain,
		).toHaveBeenCalledTimes(1);
	});

	it("two concurrent ensure() calls resolve to one row (race-safe)", async () => {
		const fake = makeFakeDb();
		const seeder = makeSeeder(fake);

		const [a, b] = await Promise.all([
			seeder.ensure("int-1"),
			seeder.ensure("int-1"),
		]);
		expect(fake.store.size).toBe(1);
		expect(a.id).toBe(b.id);
	});

	it("scopes rows by integrationId — different integration creates a different row", async () => {
		const fake = makeFakeDb();
		const seeder = makeSeeder(fake);

		const intA = await seeder.ensure("int-A");
		const intB = await seeder.ensure("int-B");

		expect(intA.id).not.toBe(intB.id);
		expect(fake.store.size).toBe(2);
	});

	it("uses 'transcript-sync' namespace (not 'crm-sync') so CRM rows aren't picked up", async () => {
		// Simulate a pre-existing crm-sync row for the same integration —
		// transcript seeder must not see it.
		const fake = makeFakeDb();
		fake.store.set(
			"int-1|crm-sync|account",
			buildRow({
				integrationId: "int-1",
				adapter: "crm-sync",
				domain: "account",
				externalRef: null,
				enabled: true,
				cursor: null,
			}),
		);
		const seeder = makeSeeder(fake);

		const row = await seeder.ensure("int-1");
		expect(row.adapter).toBe("transcript-sync");
		expect(row.id).not.toBe("sub-int-1|crm-sync|account");
		// Both rows now exist:
		expect(fake.store.size).toBe(2);
	});

	it("throws when read-fallback returns 0 rows (index mismatch)", async () => {
		const db = {
			insert: () => ({
				values: () => ({
					onConflictDoNothing: () => ({
						returning: async () => [],
					}),
				}),
			}),
		};
		const subscriptions: Pick<
			SyncSubscriptionService,
			"findByIntegrationIdAndAdapterAndDomain"
		> = {
			findByIntegrationIdAndAdapterAndDomain: mock(async () => []),
		};
		const seeder = new TranscriptSubscriptionSeeder(
			db as never,
			subscriptions as SyncSubscriptionService,
		);

		await expect(seeder.ensure("int-1")).rejects.toThrow(/race anomaly/);
	});

	it("throws when read-fallback returns >1 row (invariant violation)", async () => {
		const db = {
			insert: () => ({
				values: () => ({
					onConflictDoNothing: () => ({
						returning: async () => [],
					}),
				}),
			}),
		};
		const dup = buildRow({
			integrationId: "int-1",
			adapter: "transcript-sync",
			domain: "transcript",
			externalRef: null,
			enabled: true,
			cursor: null,
		});
		const subscriptions: Pick<
			SyncSubscriptionService,
			"findByIntegrationIdAndAdapterAndDomain"
		> = {
			findByIntegrationIdAndAdapterAndDomain: mock(async () => [dup, dup]),
		};
		const seeder = new TranscriptSubscriptionSeeder(
			db as never,
			subscriptions as SyncSubscriptionService,
		);

		await expect(seeder.ensure("int-1")).rejects.toThrow(/invariant violation/);
	});
});
