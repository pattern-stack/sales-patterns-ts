/**
 * Unit tests for CrmSubscriptionSeeder.
 *
 * Spec: /specs/2026-04-25-converge-crm-sync-on-subsystem.md §Design §4
 * (R1 #8 — race-safety via INSERT … ON CONFLICT DO NOTHING).
 *
 * Coverage:
 *   - first call inserts a row and returns it
 *   - second call (no insert — ON CONFLICT path) returns the existing row
 *   - concurrent first-call simulation: Promise.all([ensure, ensure])
 *     produces exactly one row, both promises resolve to the same row
 *   - wrong-scope queries don't return the row (separate cache key per
 *     (integration, adapter, domain))
 *   - read-fallback returning 0 rows throws (constraint mismatch indicator)
 *   - read-fallback returning >1 row throws (invariant violation)
 *
 * Mocking strategy: stub the Drizzle insert/onConflictDoNothing/returning
 * chain with an in-memory store keyed by (integrationId, adapter, domain).
 * Stub the SyncSubscriptionService.findByIntegrationIdAndAdapterAndDomain
 * to read the same store. Concurrent test relies on the in-memory unique
 * constraint via a simple Set.
 */

import { describe, expect, it, mock } from "bun:test";
import type { SyncSubscription } from "@modules/sync_subscriptions/sync_subscription.entity";
import type { SyncSubscriptionService } from "@modules/sync_subscriptions/sync_subscription.service";
import { CrmSubscriptionSeeder } from "../crm-subscription-seeder";

type Scope = `${string}|${string}|${string}`;

interface InsertValues {
	integrationId: string;
	adapter: string;
	domain: string;
	externalRef: string | null;
	enabled: boolean;
	cursor: unknown;
}

function key(s: { integrationId: string; adapter: string; domain: string }): Scope {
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

/**
 * In-memory fake of the (integration, adapter, domain) unique index +
 * Drizzle insert chain. The seeder's Drizzle path:
 *   db.insert(table).values(...).onConflictDoNothing(...).returning()
 * returns a fresh row when the key is new, or [] when the key already
 * exists.
 */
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
	return new CrmSubscriptionSeeder(
		opts.db as never,
		opts.subscriptions as SyncSubscriptionService,
	);
}

describe("CrmSubscriptionSeeder", () => {
	it("creates a row on first call", async () => {
		const fake = makeFakeDb();
		const seeder = makeSeeder(fake);

		const row = await seeder.ensure("int-1", "opportunity");
		expect(row).not.toBeNull();
		expect(row.adapter).toBe("crm-sync");
		expect(row.domain).toBe("opportunity");
		expect(row.integrationId).toBe("int-1");
		expect(row.cursor).toBeNull();
		expect(row.enabled).toBe(true);
		expect(fake.store.size).toBe(1);
	});

	it("returns the existing row on second call (no second INSERT)", async () => {
		const fake = makeFakeDb();
		const seeder = makeSeeder(fake);

		const first = await seeder.ensure("int-1", "opportunity");
		const second = await seeder.ensure("int-1", "opportunity");
		expect(second.id).toBe(first.id);
		expect(fake.store.size).toBe(1);
		// Conflict-path read fired exactly once on the second call.
		expect(
			fake.subscriptions.findByIntegrationIdAndAdapterAndDomain,
		).toHaveBeenCalledTimes(1);
	});

	it("two concurrent ensure() calls resolve to one row (race-safe)", async () => {
		const fake = makeFakeDb();
		const seeder = makeSeeder(fake);

		const [a, b] = await Promise.all([
			seeder.ensure("int-1", "account"),
			seeder.ensure("int-1", "account"),
		]);
		// In-memory store has the unique-index property: exactly one row exists.
		expect(fake.store.size).toBe(1);
		// Both promises resolve to the same row id.
		expect(a.id).toBe(b.id);
	});

	it("scopes rows by (integration, adapter, domain) — different entityType creates a different row", async () => {
		const fake = makeFakeDb();
		const seeder = makeSeeder(fake);

		const opp = await seeder.ensure("int-1", "opportunity");
		const acct = await seeder.ensure("int-1", "account");
		const contact = await seeder.ensure("int-1", "contact");

		expect(opp.id).not.toBe(acct.id);
		expect(acct.id).not.toBe(contact.id);
		expect(fake.store.size).toBe(3);
	});

	it("scopes rows by integrationId — different integration creates a different row", async () => {
		const fake = makeFakeDb();
		const seeder = makeSeeder(fake);

		const intA = await seeder.ensure("int-A", "opportunity");
		const intB = await seeder.ensure("int-B", "opportunity");

		expect(intA.id).not.toBe(intB.id);
		expect(fake.store.size).toBe(2);
	});

	it("throws when read-fallback returns 0 rows (index mismatch)", async () => {
		// Simulate ON CONFLICT skipping the insert (returning []) BUT the
		// subsequent read returning [] — this would mean the index isn't
		// applied or scope mismatch.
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
		const seeder = new CrmSubscriptionSeeder(
			db as never,
			subscriptions as SyncSubscriptionService,
		);

		await expect(seeder.ensure("int-1", "opportunity")).rejects.toThrow(
			/race anomaly/,
		);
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
			adapter: "crm-sync",
			domain: "opportunity",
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
		const seeder = new CrmSubscriptionSeeder(
			db as never,
			subscriptions as SyncSubscriptionService,
		);

		await expect(seeder.ensure("int-1", "opportunity")).rejects.toThrow(
			/invariant violation/,
		);
	});
});
