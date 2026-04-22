import { IntegrationService } from "@modules/integrations/integration.service";
import { Inject, Injectable } from "@nestjs/common";
import { HubSpotCrmAdapter } from "@integrations/adapters/crm/hubspot/hubspot-crm.adapter";
import { HubSpotAuthStrategy } from "@integrations/adapters/crm/hubspot/auth/hubspot-auth.strategy";
import { withAuthRetry } from "@subsystems/auth";
import type {
	CanonicalAccount,
	CanonicalContact,
	CanonicalOpportunity,
} from '@integrations/canonical/crm';
import type { CrmEntityType, CrmSyncCursor } from '@integrations/ports/crm-types';
import { CrmPollStrategyBase } from "./crm-poll-strategy.base";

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
 * HubSpot provider base for the three polling strategies.
 *
 * Extends `CrmPollStrategyBase` with HubSpot-specific auth injection
 * (`HubSpotAuthStrategy` class key) and cursor key (`lastModifiedDate`).
 *
 * Auth divergence vs SFDC: HubSpot injects `HubSpotAuthStrategy` directly
 * (class key) rather than the shared `CRM_AUTH_STRATEGY` token. See HS-9.
 */
abstract class HubSpotPollStrategyBase extends CrmPollStrategyBase<
	HubSpotCrmAdapter,
	HubSpotPollCursor
> {
	protected abstract readonly entityType: CrmEntityType;
	protected readonly cursorKey = "lastModifiedDate" as const;

	constructor(
		@Inject(HubSpotAuthStrategy)
		protected readonly auth: HubSpotAuthStrategy,
		protected readonly adapter: HubSpotCrmAdapter,
		private readonly integrationService: IntegrationService,
	) {
		super();
	}

	protected override async runAdapterSync(
		integrationId: string,
		cursorBag: CrmSyncCursor,
	): Promise<{ records: unknown[]; cursor: CrmSyncCursor }> {
		const integration = await this.integrationService.findById(integrationId);
		if (!integration) throw new Error(`integration ${integrationId} not found`);
		return withAuthRetry(this.auth, integrationId, (creds) =>
			this.adapter.sync(creds, this.entityType, cursorBag, {
				userId: integration.userId,
			}),
		);
	}
}

@Injectable()
export class HubSpotDealPollStrategy extends HubSpotPollStrategyBase {
	readonly label = "hubspot-poll-opportunity";
	protected readonly entityType: CrmEntityType = "opportunity";
}

@Injectable()
export class HubSpotCompanyPollStrategy extends HubSpotPollStrategyBase {
	readonly label = "hubspot-poll-account";
	protected readonly entityType: CrmEntityType = "account";
}

@Injectable()
export class HubSpotContactPollStrategy extends HubSpotPollStrategyBase {
	readonly label = "hubspot-poll-contact";
	protected readonly entityType: CrmEntityType = "contact";
}

// Re-export canonical types so callers can type Change<T> payloads.
export type { CanonicalAccount, CanonicalContact, CanonicalOpportunity };
