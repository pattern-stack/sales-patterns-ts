import type { SyncSubscription } from "@modules/sync_subscriptions/sync_subscription.entity";
import { Inject, Injectable } from "@nestjs/common";
import type { HubSpotCrmAdapter } from "../../adapters/hubspot-crm.adapter";
import { HubSpotAuthStrategy } from "../../auth/hubspot-auth.strategy";
import { withAuthRetry } from "../../auth/with-auth-retry";
import type {
	CanonicalAccount,
	CanonicalContact,
	CanonicalOpportunity,
} from "../../models";
import type { CrmEntityType, CrmSyncCursor } from "../../ports/crm-types";
import type { Change, IChangeSource } from "../protocols";

/**
 * Polling strategy cursor for HubSpot. Stored on
 * `sync_subscriptions.cursor`. Uses ISO timestamp strings matching
 * HubSpot's `hs_lastmodifieddate` format — the Search API accepts them
 * as epoch millis via `Date.getTime()`, so `cursorToDate` handles parsing.
 */
interface HubSpotPollCursor {
	lastModifiedDate?: string | undefined;
}

/**
 * Shared plumbing for the three HubSpot polling strategies.
 *
 * Mirrors `SalesforcePollStrategyBase` in shape. Differences noted inline
 * so the HS-9 comparison is straightforward:
 * - Cursor key: `lastModifiedDate` (vs `systemModstamp` on SFDC)
 * - Auth: injects `HubSpotAuthStrategy` (vs shared `CRM_AUTH_STRATEGY`)
 * - Adapter: `HubSpotCrmAdapter` (standalone, no base class — HS-4 guardrail)
 */
abstract class HubSpotPollStrategyBase<T extends { externalId: string }>
	implements IChangeSource<T>
{
	abstract readonly label: string;
	protected abstract readonly entityType: CrmEntityType;

	constructor(
		@Inject(HubSpotAuthStrategy)
		protected readonly auth: HubSpotAuthStrategy,
		protected readonly adapter: HubSpotCrmAdapter,
	) {}

	async *listChanges(subscription: SyncSubscription): AsyncIterable<Change<T>> {
		const stored = (subscription.cursor as HubSpotPollCursor | null) ?? {};
		const cursorBag: CrmSyncCursor = {};
		if (stored.lastModifiedDate) {
			cursorBag[this.entityType] = stored.lastModifiedDate;
		}

		const result = await withAuthRetry(
			this.auth,
			subscription.integrationId,
			(creds) => this.adapter.sync(creds, this.entityType, cursorBag),
		);

		const newCursor: HubSpotPollCursor = {
			lastModifiedDate:
				result.cursor[this.entityType] ?? stored.lastModifiedDate,
		};

		for (const record of result.records as unknown as T[]) {
			yield {
				externalId: record.externalId,
				// HubSpot search returns modified-or-created records; deletion is
				// not surfaced via polling (same limitation as SFDC polling).
				operation: "updated",
				record,
				cursor: newCursor,
				source: "poll",
			};
		}
	}
}

@Injectable()
export class HubSpotDealPollStrategy extends HubSpotPollStrategyBase<CanonicalOpportunity> {
	readonly label = "hubspot-poll-opportunity";
	protected readonly entityType = "opportunity" as const;
}

@Injectable()
export class HubSpotCompanyPollStrategy extends HubSpotPollStrategyBase<CanonicalAccount> {
	readonly label = "hubspot-poll-account";
	protected readonly entityType = "account" as const;
}

@Injectable()
export class HubSpotContactPollStrategy extends HubSpotPollStrategyBase<CanonicalContact> {
	readonly label = "hubspot-poll-contact";
	protected readonly entityType = "contact" as const;
}
