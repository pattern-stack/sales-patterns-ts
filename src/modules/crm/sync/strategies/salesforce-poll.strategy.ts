import { Inject, Injectable } from "@nestjs/common";
import { SalesforceCrmAdapter } from "@integrations/adapters/crm/salesforce/salesforce-crm.adapter";
import { withAuthRetry } from "@subsystems/auth";
import type { IAuthStrategy } from '@integrations/ports/crm.port';
import type { CrmEntityType, CrmSyncCursor } from '@integrations/ports/crm-types';
import type {
	CanonicalAccount,
	CanonicalContact,
	CanonicalOpportunity,
} from '@integrations/canonical/crm';
import { CRM_AUTH_STRATEGY } from "../../wiring/constants";
import { CrmPollStrategyBase } from "./crm-poll-strategy.base";

/**
 * Polling strategy cursor — persisted on `sync_subscriptions.cursor`.
 * Shape lives in the strategy, not the adapter, so each mode's storage is
 * owned end-to-end by the strategy class.
 */
interface PollCursor {
	systemModstamp?: string | undefined;
}

/**
 * Salesforce provider base for the three polling strategies.
 *
 * Extends `CrmPollStrategyBase` with SFDC-specific auth injection
 * (`CRM_AUTH_STRATEGY` token) and cursor key (`systemModstamp`).
 */
abstract class SalesforcePollStrategyBase extends CrmPollStrategyBase<
	SalesforceCrmAdapter,
	PollCursor
> {
	protected abstract readonly entityType: CrmEntityType;
	protected readonly cursorKey = "systemModstamp" as const;

	constructor(
		@Inject(CRM_AUTH_STRATEGY) protected readonly auth: IAuthStrategy,
		protected readonly adapter: SalesforceCrmAdapter,
	) {
		super();
	}

	protected override async runAdapterSync(
		integrationId: string,
		cursorBag: CrmSyncCursor,
	): Promise<{ records: unknown[]; cursor: CrmSyncCursor }> {
		return withAuthRetry(this.auth, integrationId, (creds) =>
			this.adapter.sync(creds, this.entityType, cursorBag),
		);
	}
}

@Injectable()
export class SalesforceOpportunityPollStrategy extends SalesforcePollStrategyBase {
	readonly label = "salesforce-poll-opportunity";
	protected readonly entityType: CrmEntityType = "opportunity";
}

@Injectable()
export class SalesforceAccountPollStrategy extends SalesforcePollStrategyBase {
	readonly label = "salesforce-poll-account";
	protected readonly entityType: CrmEntityType = "account";
}

@Injectable()
export class SalesforceContactPollStrategy extends SalesforcePollStrategyBase {
	readonly label = "salesforce-poll-contact";
	protected readonly entityType: CrmEntityType = "contact";
}

// Re-export canonical types so callers can type Change<T> payloads.
export type {
	CanonicalOpportunity,
	CanonicalAccount,
	CanonicalContact,
};
