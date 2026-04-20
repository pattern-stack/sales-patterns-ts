import { AccountsModule } from "@modules/accounts/accounts.module";
import { ContactsModule } from "@modules/contacts/contacts.module";
import { FieldDefinitionsModule } from "@modules/field_definitions/field_definitions.module";
import { FieldValuesModule } from "@modules/field_values/field_values.module";
import { IntegrationsModule } from "@modules/integrations/integrations.module";
import { OpportunitiesModule } from "@modules/opportunities/opportunities.module";
import { SyncRunItemsModule } from "@modules/sync_run_items/sync_run_items.module";
import { SyncRunsModule } from "@modules/sync_runs/sync_runs.module";
import { SyncSubscriptionsModule } from "@modules/sync_subscriptions/sync_subscriptions.module";
import { Module } from "@nestjs/common";
import { DatabaseModule } from "@shared/database/database.module";
import { PostgresCursorStore } from "@subsystems/sync";
import { CrmModule } from "../crm.module";
import { SyncRunRecorderService } from "./orchestration/sync-run-recorder.service";
import { AccountSyncSink, ContactSyncSink, OpportunitySyncSink } from "./sinks";
import {
	HubSpotCompanyPollStrategy,
	HubSpotContactPollStrategy,
	HubSpotDealPollStrategy,
} from "./strategies/hubspot-poll.strategy";
import {
	SalesforceAccountPollStrategy,
	SalesforceContactPollStrategy,
	SalesforceOpportunityPollStrategy,
} from "./strategies/salesforce-poll.strategy";

/**
 * Phase 1 sync engine module. Self-contained — consumers import this module
 * and resolve the three strategies, three sinks, cursor store, and
 * recorder as first-class providers. The orchestrator
 * (ExecuteSyncUseCase) is instantiable without DI because it's generic
 * over T — callers `new ExecuteSyncUseCase()` and pass components as input.
 *
 * Per spec 2026-04-19-sync-engine-protocols.md — Phase 2a hoists everything
 * here to `src/subsystems/sync/` with Protocol → Backend → Factory.
 */
@Module({
	imports: [
		DatabaseModule,
		CrmModule,
		OpportunitiesModule,
		AccountsModule,
		ContactsModule,
		FieldValuesModule,
		FieldDefinitionsModule,
		IntegrationsModule,
		SyncRunsModule,
		SyncRunItemsModule,
		SyncSubscriptionsModule,
	],
	providers: [
		SalesforceOpportunityPollStrategy,
		SalesforceAccountPollStrategy,
		SalesforceContactPollStrategy,
		HubSpotDealPollStrategy,
		HubSpotCompanyPollStrategy,
		HubSpotContactPollStrategy,
		OpportunitySyncSink,
		AccountSyncSink,
		ContactSyncSink,
		PostgresCursorStore,
		SyncRunRecorderService,
	],
	exports: [
		SalesforceOpportunityPollStrategy,
		SalesforceAccountPollStrategy,
		SalesforceContactPollStrategy,
		HubSpotDealPollStrategy,
		HubSpotCompanyPollStrategy,
		HubSpotContactPollStrategy,
		OpportunitySyncSink,
		AccountSyncSink,
		ContactSyncSink,
		PostgresCursorStore,
		SyncRunRecorderService,
	],
})
export class CrmSyncModule {}
