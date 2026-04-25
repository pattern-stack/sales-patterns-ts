/**
 * CrmSubscriptionSeeder — race-safe sync_subscriptions row provisioning.
 *
 * Spec: /specs/2026-04-25-converge-crm-sync-on-subsystem.md §Design §4
 * (R1 #8 — INSERT … ON CONFLICT DO NOTHING via the existing functional
 * unique index `sync_subscriptions_scope_uq`).
 *
 * Why this exists: sync_subscriptions rows are subscription-addressed —
 * ICursorStore reads/writes by subscription.id. The orchestrator needs a
 * row per (integrationId, adapter='crm-sync', domain=entityType,
 * externalRef=null) to get a stable id. Most syncs hit existing rows; the
 * first sync per integration creates them. Read-then-write is not race-safe
 * across parallel worker processes; this seeder uses the DB unique index
 * as the synchronization point.
 *
 * The functional index lives at drizzle/migrations/manual/002_sync_engine_tables.sql:51:
 *   CREATE UNIQUE INDEX sync_subscriptions_scope_uq
 *     ON sync_subscriptions (integration_id, adapter, domain, COALESCE(external_ref, ''));
 *
 * Drizzle's `target: [col, …]` form does NOT match a functional index — we
 * pass the raw `sql` form (R2 amendment #5). Tests can rely on the index
 * being applied (Phase 0 Step 0c verified it; live DB has it applied).
 *
 * `adapter='crm-sync'` namespacing intentionally differs from the legacy
 * dead-path's `adapter='hubspot-poll'` so the seeder won't pick up zombie
 * rows from the old ExecuteSyncUseCase legacy path.
 */

import { Inject, Injectable } from "@nestjs/common";
import { DRIZZLE, type DrizzleDB } from "@shared/database/database.module";
import {
	type SyncSubscription,
	sync_subscriptions,
} from "@modules/sync_subscriptions/sync_subscription.entity";
import { SyncSubscriptionService } from "@modules/sync_subscriptions/sync_subscription.service";
import type { CrmEntityType } from "@integrations/ports/crm-types";

const ADAPTER = "crm-sync" as const;

@Injectable()
export class CrmSubscriptionSeeder {
	constructor(
		@Inject(DRIZZLE) private readonly db: DrizzleDB,
		private readonly subscriptions: SyncSubscriptionService,
	) {}

	/**
	 * Ensure a sync_subscriptions row exists for (integrationId,
	 * adapter='crm-sync', domain=entityType, externalRef=null). Returns the
	 * row whether created or pre-existing. Race-safe: two concurrent calls
	 * with the same scope cannot create two rows.
	 *
	 * Throws if the post-INSERT read returns 0 rows (constraint mismatch
	 * indicating the unique index isn't applied) or >1 row (invariant
	 * violation — two rows for the same scope shouldn't be possible with
	 * the index in place).
	 */
	async ensure(
		integrationId: string,
		entityType: CrmEntityType,
	): Promise<SyncSubscription> {
		const inserted = await this.db
			.insert(sync_subscriptions)
			.values({
				integrationId,
				adapter: ADAPTER,
				domain: entityType,
				externalRef: null,
				enabled: true,
				cursor: null,
			})
			// `onConflictDoNothing()` without a target — Postgres treats
			// targetless ON CONFLICT DO NOTHING as "swallow conflicts from
			// any unique constraint". The relevant constraint here is the
			// functional index `sync_subscriptions_scope_uq` on
			// `(integration_id, adapter, domain, COALESCE(external_ref, ''))`
			// (drizzle/migrations/manual/002_sync_engine_tables.sql:51).
			//
			// We cannot pass `target: sql`(...)`` to Drizzle's builder — its
			// internal `escapeName` walks the target as `IndexColumn[]` and
			// crashes on a raw `SQL` instance (R2 amendment #5 was wrong on
			// this; verified via runtime stack trace 2026-04-25).
			.onConflictDoNothing()
			.returning();

		if (inserted.length > 0) {
			const row = inserted[0];
			if (!row) {
				throw new Error(
					"crm-subscription-seeder: insert returned a row that was undefined",
				);
			}
			return row;
		}

		// Conflict path — read the existing row scoped by (integration, adapter,
		// domain). External_ref is always null for the CRM subscription seed,
		// so the (integration, adapter, domain) tuple is unique on the read
		// side too.
		const existing =
			await this.subscriptions.findByIntegrationIdAndAdapterAndDomain(
				integrationId,
				ADAPTER,
				entityType,
			);
		if (existing.length === 0) {
			throw new Error(
				`crm-subscription-seeder: race anomaly — INSERT skipped via ON CONFLICT but read returned 0 rows for (${integrationId}, ${ADAPTER}, ${entityType}). Verify sync_subscriptions_scope_uq index is applied.`,
			);
		}
		if (existing.length > 1) {
			throw new Error(
				`crm-subscription-seeder: invariant violation — >1 row matches scope (${integrationId}, ${ADAPTER}, ${entityType}). Index sync_subscriptions_scope_uq missing or broken.`,
			);
		}
		const row = existing[0];
		if (!row) {
			throw new Error(
				"crm-subscription-seeder: existing[0] resolved to undefined despite length=1",
			);
		}
		return row;
	}
}
