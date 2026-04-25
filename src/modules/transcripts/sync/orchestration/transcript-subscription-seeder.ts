/**
 * TranscriptSubscriptionSeeder — race-safe sync_subscriptions row provisioning
 * for the transcript-sync demo.
 *
 * Mirrors `CrmSubscriptionSeeder` exactly — only the `ADAPTER` namespace
 * differs (`'transcript-sync'` vs `'crm-sync'`) so the seeder won't cross-
 * pollute with the CRM subscription rows. The same functional unique index
 * `sync_subscriptions_scope_uq` on
 * `(integration_id, adapter, domain, COALESCE(external_ref, ''))` provides
 * race safety across parallel worker processes.
 *
 * Why duplicate the seeder rather than parameterizing CrmSubscriptionSeeder:
 * build-first-extract-later. Two seeders is what the demo actually needs;
 * if a third domain adopts the pattern we lift to a generic
 * `SubscriptionSeeder` (or feed back to upstream codegen-patterns).
 */

import { Inject, Injectable } from "@nestjs/common";
import { DRIZZLE, type DrizzleDB } from "@shared/database/database.module";
import {
	type SyncSubscription,
	sync_subscriptions,
} from "@modules/sync_subscriptions/sync_subscription.entity";
import { SyncSubscriptionService } from "@modules/sync_subscriptions/sync_subscription.service";

const ADAPTER = "transcript-sync" as const;
const DOMAIN = "transcript" as const;

@Injectable()
export class TranscriptSubscriptionSeeder {
	constructor(
		@Inject(DRIZZLE) private readonly db: DrizzleDB,
		private readonly subscriptions: SyncSubscriptionService,
	) {}

	/**
	 * Ensure a sync_subscriptions row exists for (integrationId,
	 * adapter='transcript-sync', domain='transcript', externalRef=null).
	 * Returns the row whether created or pre-existing. Race-safe via
	 * the functional unique index.
	 */
	async ensure(integrationId: string): Promise<SyncSubscription> {
		const inserted = await this.db
			.insert(sync_subscriptions)
			.values({
				integrationId,
				adapter: ADAPTER,
				domain: DOMAIN,
				externalRef: null,
				enabled: true,
				cursor: null,
			})
			.onConflictDoNothing()
			.returning();

		if (inserted.length > 0) {
			const row = inserted[0];
			if (!row) {
				throw new Error(
					"transcript-subscription-seeder: insert returned a row that was undefined",
				);
			}
			return row;
		}

		const existing =
			await this.subscriptions.findByIntegrationIdAndAdapterAndDomain(
				integrationId,
				ADAPTER,
				DOMAIN,
			);
		if (existing.length === 0) {
			throw new Error(
				`transcript-subscription-seeder: race anomaly — INSERT skipped via ON CONFLICT but read returned 0 rows for (${integrationId}, ${ADAPTER}, ${DOMAIN}). Verify sync_subscriptions_scope_uq index is applied.`,
			);
		}
		if (existing.length > 1) {
			throw new Error(
				`transcript-subscription-seeder: invariant violation — >1 row matches scope (${integrationId}, ${ADAPTER}, ${DOMAIN}). Index sync_subscriptions_scope_uq missing or broken.`,
			);
		}
		const row = existing[0];
		if (!row) {
			throw new Error(
				"transcript-subscription-seeder: existing[0] resolved to undefined despite length=1",
			);
		}
		return row;
	}
}
