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
import { CrmModule } from "../crm.module";
import { CrmSyncJob } from "../jobs/crm-sync.job";
import { StubLoopbackFingerprintStore } from "../loopback";
import { LoopbackStoreAdapter } from "../loopback/loopback-store.adapter";
import { CrmSyncFactory } from "../use-cases/crm-sync.factory";
import { LOOPBACK_FINGERPRINT_STORE } from "../wiring/constants";
import { createOpportunityContactAssociationSyncPort } from "../wiring/association-sync-port";
// Legacy hand-authored change-source classes — kept in tree, NOT registered
// under the orchestrator's symbol tokens. Phase 4 deletes these files.
import {
	HubSpotPollAccountChangeSource,
	HubSpotPollContactChangeSource,
	SalesforcePollAccountChangeSource,
	SalesforcePollContactChangeSource,
	SalesforcePollOpportunityChangeSource,
} from "./change-sources";
// Phase 2 — opportunity × hubspot-crm adapter callback.
import { HubSpotOpportunityPollFetchFactory } from "./change-sources/hubspot-opportunity-poll-fetch";
// Phase 3 — new adapter callbacks for remaining 5 tuples.
import { SalesforceOpportunityPollFetchFactory } from "./change-sources/salesforce-opportunity-poll-fetch";
import { HubSpotAccountPollFetchFactory } from "./change-sources/hubspot-account-poll-fetch";
import { SalesforceAccountPollFetchFactory } from "./change-sources/salesforce-account-poll-fetch";
import { HubSpotContactPollFetchFactory } from "./change-sources/hubspot-contact-poll-fetch";
import { SalesforceContactPollFetchFactory } from "./change-sources/salesforce-contact-poll-fetch";
// Phase 2 — opportunity sync-source module (extended in Phase 3 to include SFDC).
import {
	OPPORTUNITY_SYNC_ADAPTER,
	OPPORTUNITY_SYNC_LOOPBACK_STORE,
	HUBSPOT_OPPORTUNITY_CHANGE_SOURCE,
	SALESFORCE_OPPORTUNITY_SYNC_ADAPTER,
	SALESFORCE_OPPORTUNITY_SYNC_LOOPBACK_STORE,
	SALESFORCE_OPPORTUNITY_CHANGE_SOURCE,
	OpportunitySyncSourceModule,
} from "./change-sources/opportunity-sync-source.module";
// Phase 3 — account + contact sync-source modules.
import {
	HUBSPOT_ACCOUNT_SYNC_ADAPTER,
	HUBSPOT_ACCOUNT_SYNC_LOOPBACK_STORE,
	HUBSPOT_ACCOUNT_CHANGE_SOURCE,
	SALESFORCE_ACCOUNT_SYNC_ADAPTER,
	SALESFORCE_ACCOUNT_SYNC_LOOPBACK_STORE,
	SALESFORCE_ACCOUNT_CHANGE_SOURCE,
	AccountSyncSourceModule,
} from "./change-sources/account-sync-source.module";
import {
	HUBSPOT_CONTACT_SYNC_ADAPTER,
	HUBSPOT_CONTACT_SYNC_LOOPBACK_STORE,
	HUBSPOT_CONTACT_CHANGE_SOURCE,
	SALESFORCE_CONTACT_SYNC_ADAPTER,
	SALESFORCE_CONTACT_SYNC_LOOPBACK_STORE,
	SALESFORCE_CONTACT_CHANGE_SOURCE,
	ContactSyncSourceModule,
} from "./change-sources/contact-sync-source.module";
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
 * CRM sync engine module — Phase 1 + 2a + Phase 2 + Phase 3 (config-driven).
 *
 * Phase 1 wired the per-canonical strategies/sinks/cursor-store/recorder as
 * first-class providers. Phase 2a registered the orchestration graph replacing
 * `SyncCrmEntitiesUseCase`. Phase 2 piloted the config-driven path for
 * opportunity × hubspot-crm. Phase 3 (this commit) rolls out the config-driven
 * path to all 5 remaining (entity, provider) tuples.
 *
 * Bindings added in Phase 3:
 *   - `AccountSyncSourceModule` + `ContactSyncSourceModule` imported — each
 *     exports two `PollChangeSource` instances (one per provider).
 *   - `OpportunitySyncSourceModule` extended: now exports both
 *     `HUBSPOT_OPPORTUNITY_CHANGE_SOURCE` and `SALESFORCE_OPPORTUNITY_CHANGE_SOURCE`.
 *   - Six adapter-callback factories registered (one per tuple):
 *       HubSpotAccountPollFetchFactory, SalesforceAccountPollFetchFactory,
 *       HubSpotContactPollFetchFactory, SalesforceContactPollFetchFactory,
 *       (opportunity hubspot already in Phase 2), SalesforceOpportunityPollFetchFactory.
 *   - Six loopback-store adapters registered (one per tuple).
 *   - Orchestrator symbol tokens (HUBSPOT/SALESFORCE_POLL_*_CHANGE_SOURCE)
 *     rebound to the new config-driven sources for all 6 tuples.
 *   - Legacy hand-authored change-source classes (HubSpotPollAccountChangeSource,
 *     HubSpotPollContactChangeSource, SalesforcePollOpportunityChangeSource,
 *     SalesforcePollAccountChangeSource, SalesforcePollContactChangeSource)
 *     are NOT registered as orchestrator tokens; their class providers stay
 *     in the list but are unbound until Phase 4 deletes the files.
 *
 * The dead `*-sync.sink.ts` providers + `*PollStrategy` providers stay
 * through Phase 4 cleanup (legacy path + live validation still ongoing).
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
		// Phase 2 — config-driven change sources for opportunity (both providers).
		// Exports HUBSPOT_OPPORTUNITY_CHANGE_SOURCE + SALESFORCE_OPPORTUNITY_CHANGE_SOURCE.
		OpportunitySyncSourceModule,
		// Phase 3 — config-driven change sources for account + contact (both providers).
		AccountSyncSourceModule,
		ContactSyncSourceModule,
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

		// Legacy hand-authored change-source classes — kept in providers so
		// they survive module init without DI errors, but NOT bound under the
		// orchestrator's symbol tokens (which are now all config-driven).
		// Phase 4 deletes these class registrations + their files.
		HubSpotPollAccountChangeSource,
		HubSpotPollContactChangeSource,
		SalesforcePollAccountChangeSource,
		SalesforcePollContactChangeSource,
		SalesforcePollOpportunityChangeSource,

		// ── Phase 2 — opportunity × hubspot-crm (config-driven) ──────
		// Adapter callback factory + loopback-store adapter token.
		// HUBSPOT_OPPORTUNITY_CHANGE_SOURCE is exported by OpportunitySyncSourceModule.
		HubSpotOpportunityPollFetchFactory,
		{
			provide: OPPORTUNITY_SYNC_ADAPTER,
			useFactory: (factory: HubSpotOpportunityPollFetchFactory) =>
				factory.build(),
			inject: [HubSpotOpportunityPollFetchFactory],
		},
		{
			provide: OPPORTUNITY_SYNC_LOOPBACK_STORE,
			useFactory: (store: StubLoopbackFingerprintStore) =>
				new LoopbackStoreAdapter(store, "opportunity"),
			inject: [{ token: LOOPBACK_FINGERPRINT_STORE, optional: false }],
		},
		// Bind orchestrator token to the config-driven source.
		{
			provide: HUBSPOT_POLL_OPPORTUNITY_CHANGE_SOURCE,
			useExisting: HUBSPOT_OPPORTUNITY_CHANGE_SOURCE,
		},

		// ── Phase 3 — opportunity × salesforce-crm (config-driven) ───
		SalesforceOpportunityPollFetchFactory,
		{
			provide: SALESFORCE_OPPORTUNITY_SYNC_ADAPTER,
			useFactory: (factory: SalesforceOpportunityPollFetchFactory) =>
				factory.build(),
			inject: [SalesforceOpportunityPollFetchFactory],
		},
		{
			provide: SALESFORCE_OPPORTUNITY_SYNC_LOOPBACK_STORE,
			useFactory: (store: StubLoopbackFingerprintStore) =>
				new LoopbackStoreAdapter(store, "opportunity"),
			inject: [{ token: LOOPBACK_FINGERPRINT_STORE, optional: false }],
		},
		{
			provide: SALESFORCE_POLL_OPPORTUNITY_CHANGE_SOURCE,
			useExisting: SALESFORCE_OPPORTUNITY_CHANGE_SOURCE,
		},

		// ── Phase 3 — account × hubspot-crm (config-driven) ─────────
		HubSpotAccountPollFetchFactory,
		{
			provide: HUBSPOT_ACCOUNT_SYNC_ADAPTER,
			useFactory: (factory: HubSpotAccountPollFetchFactory) =>
				factory.build(),
			inject: [HubSpotAccountPollFetchFactory],
		},
		{
			provide: HUBSPOT_ACCOUNT_SYNC_LOOPBACK_STORE,
			useFactory: (store: StubLoopbackFingerprintStore) =>
				new LoopbackStoreAdapter(store, "account"),
			inject: [{ token: LOOPBACK_FINGERPRINT_STORE, optional: false }],
		},
		{
			provide: HUBSPOT_POLL_ACCOUNT_CHANGE_SOURCE,
			useExisting: HUBSPOT_ACCOUNT_CHANGE_SOURCE,
		},

		// ── Phase 3 — account × salesforce-crm (config-driven) ───────
		SalesforceAccountPollFetchFactory,
		{
			provide: SALESFORCE_ACCOUNT_SYNC_ADAPTER,
			useFactory: (factory: SalesforceAccountPollFetchFactory) =>
				factory.build(),
			inject: [SalesforceAccountPollFetchFactory],
		},
		{
			provide: SALESFORCE_ACCOUNT_SYNC_LOOPBACK_STORE,
			useFactory: (store: StubLoopbackFingerprintStore) =>
				new LoopbackStoreAdapter(store, "account"),
			inject: [{ token: LOOPBACK_FINGERPRINT_STORE, optional: false }],
		},
		{
			provide: SALESFORCE_POLL_ACCOUNT_CHANGE_SOURCE,
			useExisting: SALESFORCE_ACCOUNT_CHANGE_SOURCE,
		},

		// ── Phase 3 — contact × hubspot-crm (config-driven) ──────────
		HubSpotContactPollFetchFactory,
		{
			provide: HUBSPOT_CONTACT_SYNC_ADAPTER,
			useFactory: (factory: HubSpotContactPollFetchFactory) =>
				factory.build(),
			inject: [HubSpotContactPollFetchFactory],
		},
		{
			provide: HUBSPOT_CONTACT_SYNC_LOOPBACK_STORE,
			useFactory: (store: StubLoopbackFingerprintStore) =>
				new LoopbackStoreAdapter(store, "contact"),
			inject: [{ token: LOOPBACK_FINGERPRINT_STORE, optional: false }],
		},
		{
			provide: HUBSPOT_POLL_CONTACT_CHANGE_SOURCE,
			useExisting: HUBSPOT_CONTACT_CHANGE_SOURCE,
		},

		// ── Phase 3 — contact × salesforce-crm (config-driven) ───────
		SalesforceContactPollFetchFactory,
		{
			provide: SALESFORCE_CONTACT_SYNC_ADAPTER,
			useFactory: (factory: SalesforceContactPollFetchFactory) =>
				factory.build(),
			inject: [SalesforceContactPollFetchFactory],
		},
		{
			provide: SALESFORCE_CONTACT_SYNC_LOOPBACK_STORE,
			useFactory: (store: StubLoopbackFingerprintStore) =>
				new LoopbackStoreAdapter(store, "contact"),
			inject: [{ token: LOOPBACK_FINGERPRINT_STORE, optional: false }],
		},
		{
			provide: SALESFORCE_POLL_CONTACT_CHANGE_SOURCE,
			useExisting: SALESFORCE_CONTACT_CHANGE_SOURCE,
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
