import { AccountRepository } from "@modules/accounts/account.repository";
import { AccountService } from "@modules/accounts/account.service";
import { AccountsModule } from "@modules/accounts/accounts.module";
import { ContactRepository } from "@modules/contacts/contact.repository";
import { ContactService } from "@modules/contacts/contact.service";
import { ContactsModule } from "@modules/contacts/contacts.module";
import { FieldDefinitionsModule } from "@modules/field_definitions/field_definitions.module";
import { FieldValuesModule } from "@modules/field_values/field_values.module";
import { IntegrationsModule } from "@modules/integrations/integrations.module";
import { OpportunitiesModule } from "@modules/opportunities/opportunities.module";
import { OpportunityRepository } from "@modules/opportunities/opportunity.repository";
import { OpportunityContactsModule } from "@modules/opportunity_contacts/opportunity_contacts.module";
import { OpportunityContactRepository } from "@modules/opportunity_contacts/opportunity_contact.repository";
import { OpportunityContactService } from "@modules/opportunity_contacts/opportunity_contact.service";
import { SyncRunItemRepository } from "@modules/sync_run_items/sync_run_item.repository";
import { SyncRunItemsModule } from "@modules/sync_run_items/sync_run_items.module";
import { SyncRunsModule } from "@modules/sync_runs/sync_runs.module";
import { SyncSubscriptionsModule } from "@modules/sync_subscriptions/sync_subscriptions.module";
import { Module } from "@nestjs/common";
import { DatabaseModule } from "@shared/database/database.module";
import {
	ExecuteSyncUseCase,
	PostgresCursorStore,
	SyncRunRecorderService,
} from "@subsystems/sync";
import { SYNC_CHANGE_SOURCE } from "@shared/subsystems/sync";
import { CrmModule } from "../crm.module";
import { CrmSyncJob } from "../jobs/crm-sync.job";
import { StubLoopbackFingerprintStore } from "../loopback";
import { LoopbackStoreAdapter } from "../loopback/loopback-store.adapter";
import { CrmSyncFactory } from "../use-cases/crm-sync.factory";
import { LOOPBACK_FINGERPRINT_STORE } from "../wiring/constants";
import { createOpportunityContactAssociationSyncPort } from "../wiring/association-sync-port";
import {
	HubSpotPollAccountChangeSource,
	HubSpotPollContactChangeSource,
	// HubSpotPollOpportunityChangeSource is kept in tree but NOT registered
	// as the HUBSPOT_POLL_OPPORTUNITY_CHANGE_SOURCE binding — replaced by
	// the config-driven PollChangeSource from OpportunitySyncSourceModule
	// (Phase 2, feat/59-config-driven-change-sources). Delete in Phase 4.
	SalesforcePollAccountChangeSource,
	SalesforcePollContactChangeSource,
	SalesforcePollOpportunityChangeSource,
} from "./change-sources";
import {
	HubSpotOpportunityPollFetchFactory,
} from "./change-sources/hubspot-opportunity-poll-fetch";
import {
	OPPORTUNITY_SYNC_ADAPTER,
	OPPORTUNITY_SYNC_LOOPBACK_STORE,
	OpportunitySyncSourceModule,
} from "./change-sources/opportunity-sync-source.module";
import {
	CrmAssociationPostPass,
	OPPORTUNITY_CONTACT_ASSOCIATION_SYNC_PORT,
} from "./orchestration/crm-association-post-pass";
import {
	ACCOUNT_SINK,
	CONTACT_SINK,
	CrmSyncOrchestrator,
	HUBSPOT_POLL_ACCOUNT_CHANGE_SOURCE,
	HUBSPOT_POLL_CONTACT_CHANGE_SOURCE,
	HUBSPOT_POLL_OPPORTUNITY_CHANGE_SOURCE,
	OPPORTUNITY_SINK,
	SALESFORCE_POLL_ACCOUNT_CHANGE_SOURCE,
	SALESFORCE_POLL_CONTACT_CHANGE_SOURCE,
	SALESFORCE_POLL_OPPORTUNITY_CHANGE_SOURCE,
} from "./orchestration/crm-sync.orchestrator";
import { CrmSubscriptionSeeder } from "./orchestration/crm-subscription-seeder";
import { AccountSink } from "./sinks/account.sink";
import { ContactSink } from "./sinks/contact.sink";
import { OpportunitySink } from "./sinks/opportunity.sink";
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
 * CRM sync engine module — Phase 1 + 2a + Phase 2 (config-driven sources).
 *
 * Phase 1 wired the per-canonical strategies/sinks/cursor-store/recorder as
 * first-class providers. Phase 2a (previous commit) registers the new
 * orchestration graph that replaces `SyncCrmEntitiesUseCase` for HubSpot.
 *
 * Phase 2 (feat/59-config-driven-change-sources): the opportunity × hubspot-crm
 * pilot replaces `HubSpotPollOpportunityChangeSource` (hand-authored class) with
 * the config-driven `PollChangeSource` instantiated by `OpportunitySyncSourceModule`
 * (#226-7 pattern). Account and contact remain on the legacy class path until
 * Phase 3 (when all three tuples get detection blocks).
 *
 * Bindings changed in Phase 2:
 *   - `OpportunitySyncSourceModule` imported — exports `SYNC_CHANGE_SOURCE`
 *     backed by `PollChangeSource<CanonicalOpportunity>`.
 *   - `OPPORTUNITY_SYNC_ADAPTER` provided via `HubSpotOpportunityPollFetchFactory`
 *     (the adapter callback the primitive calls per run).
 *   - `OPPORTUNITY_SYNC_LOOPBACK_STORE` provided via `LoopbackStoreAdapter`
 *     wrapping the existing `StubLoopbackFingerprintStore` — composes
 *     `createLoopbackMiddleware` inside `OpportunitySyncSourceModule`.
 *   - `HUBSPOT_POLL_OPPORTUNITY_CHANGE_SOURCE` now uses `SYNC_CHANGE_SOURCE`
 *     (from the new module) instead of `HubSpotPollOpportunityChangeSource`.
 *   - `HubSpotPollOpportunityChangeSource` is NOT registered or exported;
 *     the class file is kept in tree until Phase 4 deletes it.
 *
 * The dead `*-sync.sink.ts` providers + the dead Salesforce/HubSpot
 * `*PollStrategy` providers stay registered through Phase 3 cleanup
 * (per spec §Phase 3 — bulk delete after Phase 2b live validation).
 */
@Module({
	imports: [
		DatabaseModule,
		CrmModule,
		OpportunitiesModule,
		AccountsModule,
		ContactsModule,
		OpportunityContactsModule,
		FieldValuesModule,
		FieldDefinitionsModule,
		IntegrationsModule,
		SyncRunsModule,
		SyncRunItemsModule,
		SyncSubscriptionsModule,
		// Phase 2 — config-driven change source for opportunity × hubspot-crm.
		// Exports SYNC_CHANGE_SOURCE backed by PollChangeSource<CanonicalOpportunity>.
		OpportunitySyncSourceModule,
	],
	providers: [
		// ── Phase 1 (live, untouched) ────────────────────────────────
		SalesforceOpportunityPollStrategy,
		SalesforceAccountPollStrategy,
		SalesforceContactPollStrategy,
		HubSpotDealPollStrategy,
		HubSpotCompanyPollStrategy,
		HubSpotContactPollStrategy,
		// Dead-code sinks, retained until Phase 3 cleanup so we don't churn
		// the providers list during the 2a wiring window.
		OpportunitySyncSink,
		AccountSyncSink,
		ContactSyncSink,
		PostgresCursorStore,
		SyncRunRecorderService,

		// ── Phase 2a — new orchestration providers ───────────────────
		AccountSink,
		ContactSink,
		OpportunitySink,
		{ provide: ACCOUNT_SINK, useExisting: AccountSink },
		{ provide: CONTACT_SINK, useExisting: ContactSink },
		{ provide: OPPORTUNITY_SINK, useExisting: OpportunitySink },

		// HubSpot poll change sources — account + contact stay on the legacy
		// class path through Phase 3. Opportunity is now config-driven (below).
		HubSpotPollAccountChangeSource,
		HubSpotPollContactChangeSource,
		{
			provide: HUBSPOT_POLL_ACCOUNT_CHANGE_SOURCE,
			useExisting: HubSpotPollAccountChangeSource,
		},
		{
			provide: HUBSPOT_POLL_CONTACT_CHANGE_SOURCE,
			useExisting: HubSpotPollContactChangeSource,
		},

		// Phase 2 — opportunity × hubspot-crm via config-driven PollChangeSource.
		// SYNC_CHANGE_SOURCE is exported by OpportunitySyncSourceModule (imported
		// above). We alias it to the orchestrator's symbol token here.
		{
			provide: HUBSPOT_POLL_OPPORTUNITY_CHANGE_SOURCE,
			useExisting: SYNC_CHANGE_SOURCE,
		},

		// Phase 2 — adapter callback token. The factory's `build()` closes over
		// the HubSpot auth strategy, adapter, and integration service; the
		// resulting PollFetchCallback<HubSpotOpportunityRecord> is the value
		// OPPORTUNITY_SYNC_ADAPTER resolves to.
		HubSpotOpportunityPollFetchFactory,
		{
			provide: OPPORTUNITY_SYNC_ADAPTER,
			useFactory: (factory: HubSpotOpportunityPollFetchFactory) =>
				factory.build(),
			inject: [HubSpotOpportunityPollFetchFactory],
		},

		// Phase 2 — loopback middleware token. Wraps the existing
		// StubLoopbackFingerprintStore in the upstream ILoopbackFingerprintStore
		// interface so createLoopbackMiddleware can compose it.
		// LOOPBACK_FINGERPRINT_STORE is provided by CrmModule (imported above).
		{
			provide: OPPORTUNITY_SYNC_LOOPBACK_STORE,
			useFactory: (store: StubLoopbackFingerprintStore) =>
				new LoopbackStoreAdapter(store, "opportunity"),
			inject: [{ token: LOOPBACK_FINGERPRINT_STORE, optional: false }],
		},

		// Salesforce poll change sources, bound under symbol tokens.
		SalesforcePollAccountChangeSource,
		SalesforcePollContactChangeSource,
		SalesforcePollOpportunityChangeSource,
		{
			provide: SALESFORCE_POLL_ACCOUNT_CHANGE_SOURCE,
			useExisting: SalesforcePollAccountChangeSource,
		},
		{
			provide: SALESFORCE_POLL_CONTACT_CHANGE_SOURCE,
			useExisting: SalesforcePollContactChangeSource,
		},
		{
			provide: SALESFORCE_POLL_OPPORTUNITY_CHANGE_SOURCE,
			useExisting: SalesforcePollOpportunityChangeSource,
		},

		// ICursorStore — string token the orchestrator @Injects.
		{ provide: "ICursorStore", useExisting: PostgresCursorStore },

		// ExecuteSyncUseCase — generic, no constructor; single instance.
		{ provide: ExecuteSyncUseCase, useFactory: () => new ExecuteSyncUseCase() },

		{
			provide: OPPORTUNITY_CONTACT_ASSOCIATION_SYNC_PORT,
			useFactory: (
				service: OpportunityContactService,
				repo: OpportunityContactRepository,
				oppRepo: OpportunityRepository,
				contactRepo: ContactRepository,
			) =>
				createOpportunityContactAssociationSyncPort(
					service,
					repo,
					oppRepo,
					contactRepo,
				),
			inject: [
				OpportunityContactService,
				OpportunityContactRepository,
				OpportunityRepository,
				ContactRepository,
			],
		},

		CrmSubscriptionSeeder,
		CrmAssociationPostPass,
		CrmSyncOrchestrator,

		CrmSyncFactory,
		CrmSyncJob,
	],
	exports: [
		// Phase 1 surface (consumers across the repo still resolve these).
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
		// Phase 2a — orchestrator + dispatcher are public so consumers
		// outside this module (smoke scripts, future MCP tools) can resolve
		// them. The job handler is internal — JobsDomainModule discovers it
		// via the decorator-driven module-singleton map, no DI export needed.
		CrmSyncOrchestrator,
		CrmSyncFactory,
	],
})
export class CrmSyncModule {}
