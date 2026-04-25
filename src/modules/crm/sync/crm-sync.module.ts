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
import { CrmSyncFactory } from "../use-cases/crm-sync.factory";
import { LOOPBACK_FINGERPRINT_STORE } from "../wiring/constants";
import { createOpportunityContactAssociationSyncPort } from "../wiring/association-sync-port";
import {
	HubSpotPollAccountChangeSource,
	HubSpotPollContactChangeSource,
	HubSpotPollOpportunityChangeSource,
	SalesforcePollAccountChangeSource,
	SalesforcePollContactChangeSource,
	SalesforcePollOpportunityChangeSource,
} from "./change-sources";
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
 * Phase 1 + 2a sync engine module.
 *
 * Phase 1 wired the per-canonical strategies/sinks/cursor-store/recorder as
 * first-class providers. Phase 2a (this commit) registers the new orchestration
 * graph that replaces `SyncCrmEntitiesUseCase` for HubSpot:
 *   - `OpportunitySink` / `AccountSink` / `ContactSink` (the new
 *     ISyncSink<Canonical*> impls — bound to the symbol tokens consumed by
 *     CrmSyncOrchestrator).
 *   - `HubSpotPollOpportunity/Account/ContactChangeSource` (the new
 *     IChangeSource<Canonical*> impls — bound to the symbol tokens).
 *   - `CrmAssociationPostPass` / `CrmSubscriptionSeeder` / `CrmSyncOrchestrator`
 *     (`@Injectable` — direct providers).
 *   - `OPPORTUNITY_CONTACT_ASSOCIATION_SYNC_PORT` — the existing wiring
 *     factory (used today by the legacy `SyncCrmEntitiesUseCase`) re-bound
 *     under the new token so the post-pass can `@Inject` it.
 *   - `'ICursorStore'` (string token) — the orchestrator reads cursor state
 *     post-sync to surface in the completed event.
 *   - `ExecuteSyncUseCase` — instantiated via `useFactory` because the class
 *     is generic over T and has no constructor.
 *
 * The dead `*-sync.sink.ts` providers + the dead Salesforce/HubSpot
 * `*PollStrategy` providers stay registered through Phase 3 cleanup
 * (per spec §Phase 3 — bulk delete after Phase 2b live validation).
 *
 * Per spec 2026-04-19-sync-engine-protocols.md — Phase 2a hoisted the
 * Protocol/Backend/Factory split to `src/subsystems/sync/`.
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
		// Concrete sinks bound under symbol tokens consumed by the
		// orchestrator. The class itself is also registered (so DI can
		// resolve the constructor); the symbol-token providers re-export it.
		AccountSink,
		ContactSink,
		OpportunitySink,
		{ provide: ACCOUNT_SINK, useExisting: AccountSink },
		{ provide: CONTACT_SINK, useExisting: ContactSink },
		{ provide: OPPORTUNITY_SINK, useExisting: OpportunitySink },

		// HubSpot poll change sources, bound under symbol tokens.
		HubSpotPollAccountChangeSource,
		HubSpotPollContactChangeSource,
		HubSpotPollOpportunityChangeSource,
		{
			provide: HUBSPOT_POLL_ACCOUNT_CHANGE_SOURCE,
			useExisting: HubSpotPollAccountChangeSource,
		},
		{
			provide: HUBSPOT_POLL_CONTACT_CHANGE_SOURCE,
			useExisting: HubSpotPollContactChangeSource,
		},
		{
			provide: HUBSPOT_POLL_OPPORTUNITY_CHANGE_SOURCE,
			useExisting: HubSpotPollOpportunityChangeSource,
		},

		// Salesforce poll change sources, bound under symbol tokens.
		// Auth resolves via CRM_AUTH_STRATEGY (exported by CrmModule, imported
		// here via CrmModule). SalesforceCrmAdapter is similarly re-exported.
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

		// ICursorStore — bound to the existing PostgresCursorStore (already
		// declared above). String token because the orchestrator declares the
		// dependency as `@Inject('ICursorStore')`.
		{ provide: "ICursorStore", useExisting: PostgresCursorStore },

		// LOOPBACK_FINGERPRINT_STORE is provided by CrmModule (re-exported
		// here via the import). The new HubSpot change-sources @Inject the
		// token directly.

		// ExecuteSyncUseCase — class is generic over T and has no constructor.
		// Instantiate once via useFactory; the orchestrator passes typed
		// strategies/sinks per call so the single instance serves all entity types.
		{ provide: ExecuteSyncUseCase, useFactory: () => new ExecuteSyncUseCase() },

		// Association post-pass needs an OpportunityContactAssociationSyncPort.
		// The existing factory (already used by legacy SyncCrmEntitiesUseCase)
		// closes over the OpportunityContact service + repos; rebind the result
		// under the new token so CrmAssociationPostPass can @Inject it.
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

		// ── Per-integration dispatch + job handler ───────────────────
		// Both moved here from CrmModule so CrmSyncFactory can @Inject
		// CrmSyncOrchestrator without a module cycle (CrmModule has no
		// visibility into CrmSyncModule because the relationship is
		// CrmSyncModule -> imports -> CrmModule).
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
