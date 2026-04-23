import { AccountsModule } from "@modules/accounts/accounts.module";
import { ContactsModule } from "@modules/contacts/contacts.module";
import { FieldDefinitionsModule } from "@modules/field_definitions/field_definitions.module";
import { FieldDefinitionService } from "@modules/field_definitions/field_definition.service";
import { FieldValuesModule } from "@modules/field_values/field_values.module";
import { IntegrationService } from "@modules/integrations/integration.service";
import { IntegrationsModule } from "@modules/integrations/integrations.module";
import { ConnectIntegrationUseCase } from "@modules/integrations/use-cases/connect-integration.use-case";
import { RefreshIntegrationUseCase } from "@modules/integrations/use-cases/refresh-integration.use-case";
import { OpportunitiesModule } from "@modules/opportunities/opportunities.module";
import { OpportunityContactsModule } from "@modules/opportunity_contacts/opportunity_contacts.module";
import { PipelinesModule } from "@modules/pipelines/pipelines.module";
import { RecordTypesModule } from "@modules/record_types/record_types.module";
import { StagesModule } from "@modules/stages/stages.module";
import { Module } from "@nestjs/common";
import { DRIZZLE } from "@shared/constants/tokens";
import { DatabaseModule } from "@shared/database/database.module";
import type { DrizzleClient } from "@shared/types/drizzle";

import { SalesforceCrmAdapter } from "@integrations/adapters/crm";
import { HubSpotCrmAdapter } from "@integrations/adapters/crm/hubspot/hubspot-crm.adapter";
import {
	InMemoryOAuthStateStore,
	OAUTH_STATE_STORE,
} from "@integrations/auth/shared/oauth-state.store";
import { HubSpotAuthStrategy } from "@integrations/adapters/crm/hubspot/auth/hubspot-auth.strategy";
import {
	DEFAULT_HUBSPOT_SCOPES,
	HUBSPOT_OAUTH_CONFIG,
	type HubSpotOAuthConfig,
} from "@integrations/adapters/crm/hubspot/auth/hubspot-oauth-config";
import { SalesforceOAuthController } from "@integrations/adapters/crm/salesforce/auth/salesforce-oauth.controller";
import {
	CRM_OAUTH_SUCCESS_REDIRECT,
	SALESFORCE_OAUTH_REDIRECT,
	type SalesforceOAuthRedirects,
	SalesforceOAuthUseCase,
} from "@integrations/adapters/crm/salesforce/auth/salesforce-oauth.use-case";
import { HubSpotOAuthController } from "@integrations/adapters/crm/hubspot/auth/hubspot-oauth.controller";
import {
	HUBSPOT_OAUTH_SUCCESS_REDIRECT,
	type HubSpotOAuthRedirects,
	HubSpotOAuthUseCase,
} from "@integrations/adapters/crm/hubspot/auth/hubspot-oauth.use-case";
import { SalesforceAuthStrategy } from "@integrations/adapters/crm/salesforce/auth/salesforce-auth.strategy";
import {
	loadSalesforceOAuthConfigFromEnv,
	SALESFORCE_OAUTH_CONFIG,
	type SalesforceOAuthConfig,
} from "@integrations/adapters/crm/salesforce/auth/salesforce-oauth-config";
import {
	CRM_ADAPTER_DOMAINS,
	type CrmAdapterDomain,
} from "./constants/adapter-domains";
import { StubLoopbackFingerprintStore } from "./loopback";
import type { IAuthStrategy, ICrmPort } from "@integrations/ports/crm.port";
import { StubSyncSubscriptionStore } from "./subscriptions";
import { CrmSyncFactory } from "./use-cases/crm-sync.factory";
import { CrmSyncJob } from "./jobs/crm-sync.job";
import { CrmSyncTriggerController } from "./sync-trigger.controller";
import { TriggerCrmSyncUseCase } from "./use-cases/trigger-crm-sync.use-case";
import { createTransactionRunner } from "./wiring/entity-sync-ports";
import {
	CRM_AUTH_STRATEGY,
	CRM_AUTH_STRATEGY_REGISTRY,
	CRM_PORT_REGISTRY,
	CRM_SYNC_V2_FLAG,
	CRM_TX_RUNNER,
	LOOPBACK_FINGERPRINT_STORE,
	SYNC_SUBSCRIPTION_STORE,
} from "./wiring/constants";

/**
 * CRM sync engine — NestJS wiring surface (Stack B7).
 *
 * Registers:
 * - Stub auth strategy (real SalesforceAuthStrategy lands in Stack D, task #22)
 * - Salesforce adapter + CRM_PORT_REGISTRY keyed by ADAPTER_DOMAINS
 * - CRM_SYNC_V2 feature flag (env-driven, default true during migration)
 * - Shared stubs for subscription cursors + loopback fingerprints — singletons
 *   so SyncCrmEntitiesUseCase (inbound) and WriteCrmFieldUseCase (outbound)
 *   consult the same fingerprint map
 * - Sync ports: factory-function adapters from real codegen services to the
 *   narrow B4/B5/B6 port interfaces
 *
 * The CrmModule imports every CRM entity module rather than re-wiring their
 * providers, so repository/service lifecycles stay owned by their home module.
 *
 * CRM_PORT_REGISTRY is keyed by CrmAdapterDomain ('salesforce-crm',
 * 'hubspot-crm'). Callers dispatch by reading integration.provider at runtime.
 */
@Module({
	imports: [
		DatabaseModule,
		AccountsModule,
		ContactsModule,
		OpportunitiesModule,
		FieldDefinitionsModule,
		FieldValuesModule,
		PipelinesModule,
		StagesModule,
		RecordTypesModule,
		OpportunityContactsModule,
		IntegrationsModule,
	],
	providers: [
		SalesforceCrmAdapter,

		// OAuth config + redirects — sourced from env at module boot
		{
			provide: SALESFORCE_OAUTH_CONFIG,
			useFactory: (): SalesforceOAuthConfig => {
				// In dev/test mode (no SFDC creds set) we emit a harmless placeholder
				// config so the module boots; the stub auth strategy wins the
				// CRM_AUTH_STRATEGY factory below and never reaches this config.
				if (
					!process.env.SALESFORCE_CLIENT_ID ||
					!process.env.SALESFORCE_CLIENT_SECRET
				) {
					return {
						clientId: "dev-placeholder",
						clientSecret: "dev-placeholder",
						authDomain:
							process.env.SALESFORCE_AUTH_DOMAIN ?? "login.salesforce.com",
						apiVersion: process.env.SALESFORCE_API_VERSION ?? "60.0",
					};
				}
				return loadSalesforceOAuthConfigFromEnv();
			},
		},
		{
			provide: SALESFORCE_OAUTH_REDIRECT,
			useFactory: (): SalesforceOAuthRedirects => ({
				redirectUri:
					process.env.SALESFORCE_REDIRECT_URI ??
					"http://localhost:3000/crm/oauth/salesforce/callback",
				successRedirect:
					process.env.CRM_OAUTH_SUCCESS_REDIRECT ?? "/integrations",
			}),
		},
		{
			provide: CRM_AUTH_STRATEGY,
			useFactory: (
				integrationService: IntegrationService,
				refreshUseCase: RefreshIntegrationUseCase,
				config: SalesforceOAuthConfig,
			): IAuthStrategy =>
				new SalesforceAuthStrategy({
					integrationService,
					refreshUseCase,
					config,
				}),
			inject: [
				IntegrationService,
				RefreshIntegrationUseCase,
				SALESFORCE_OAUTH_CONFIG,
			],
		},
		// OAuth state store — in-memory today, Redis via Stack D prod work.
		// Shared by both SFDC and HubSpot OAuth flows.
		{
			provide: OAUTH_STATE_STORE,
			useFactory: () => new InMemoryOAuthStateStore(),
		},
		// OAuth flow use case (doesn't depend on auth strategy).
		{
			provide: SalesforceOAuthUseCase,
			useFactory: (
				config: SalesforceOAuthConfig,
				redirects: SalesforceOAuthRedirects,
				stateStore: InMemoryOAuthStateStore,
				connect: ConnectIntegrationUseCase,
			) => new SalesforceOAuthUseCase(config, redirects, stateStore, connect),
			inject: [
				SALESFORCE_OAUTH_CONFIG,
				SALESFORCE_OAUTH_REDIRECT,
				OAUTH_STATE_STORE,
				ConnectIntegrationUseCase,
			],
		},

		// ── HubSpot (Gate-1 second consumer for auth subsystem extraction) ───
		{
			provide: HUBSPOT_OAUTH_CONFIG,
			useFactory: (): HubSpotOAuthConfig => {
				// Dev/test parity with SFDC: when HubSpot creds aren't set, emit a
				// placeholder so NestJS can still resolve the providers that inject
				// this token; HubSpotAuthStrategy + HubSpotOAuthUseCase factories
				// swap to no-ops when unconfigured.
				const clientId = process.env.HUBSPOT_CLIENT_ID ?? "dev-placeholder";
				const clientSecret =
					process.env.HUBSPOT_CLIENT_SECRET ?? "dev-placeholder";
				const redirectUri =
					process.env.HUBSPOT_REDIRECT_URI ??
					"http://localhost:9000/crm/oauth/hubspot/callback";
				return {
					clientId,
					clientSecret,
					redirectUri,
					scopes: DEFAULT_HUBSPOT_SCOPES,
				};
			},
		},
		{
			provide: HUBSPOT_OAUTH_SUCCESS_REDIRECT,
			useFactory: (): HubSpotOAuthRedirects => ({
				successRedirect:
					process.env.CRM_OAUTH_SUCCESS_REDIRECT ?? "/integrations",
			}),
		},
		// HubSpot auth strategy — registered by class so consumers (smoke scripts,
		// future dispatch registry) can `app.get(HubSpotAuthStrategy)` directly.
		{
			provide: HubSpotAuthStrategy,
			useFactory: (
				integrationService: IntegrationService,
				refreshUseCase: RefreshIntegrationUseCase,
				config: HubSpotOAuthConfig,
			): HubSpotAuthStrategy =>
				new HubSpotAuthStrategy({ integrationService, refreshUseCase, config }),
			inject: [
				IntegrationService,
				RefreshIntegrationUseCase,
				HUBSPOT_OAUTH_CONFIG,
			],
		},
		{
			provide: HubSpotOAuthUseCase,
			useFactory: (
				config: HubSpotOAuthConfig,
				redirects: HubSpotOAuthRedirects,
				stateStore: InMemoryOAuthStateStore,
				connect: ConnectIntegrationUseCase,
			) => new HubSpotOAuthUseCase(config, redirects, stateStore, connect),
			inject: [
				HUBSPOT_OAUTH_CONFIG,
				HUBSPOT_OAUTH_SUCCESS_REDIRECT,
				OAUTH_STATE_STORE,
				ConnectIntegrationUseCase,
			],
		},
		// Wire the adapter's authStrategy from the DI-chosen strategy.
		{
			provide: SalesforceCrmAdapter,
			useFactory: (authStrategy: IAuthStrategy) =>
				new SalesforceCrmAdapter({ authStrategy }),
			inject: [CRM_AUTH_STRATEGY],
		},
		{
			provide: HubSpotCrmAdapter,
			useFactory: (
				authStrategy: HubSpotAuthStrategy,
				fieldDef: FieldDefinitionService,
			) =>
				new HubSpotCrmAdapter({
					authStrategy,
					fieldDefinitionReader: {
						listKeys: async (userId, entityType) => {
							const defs = await fieldDef.findByUserIdAndEntityType(
								userId,
								entityType,
							);
							return defs.map((d) => d.key);
						},
					},
				}),
			inject: [HubSpotAuthStrategy, FieldDefinitionService],
		},
		{
			provide: CRM_PORT_REGISTRY,
			useFactory: (sfdc: SalesforceCrmAdapter, hs: HubSpotCrmAdapter) =>
				new Map<CrmAdapterDomain, ICrmPort>([
					[CRM_ADAPTER_DOMAINS.SalesforceCrm, sfdc],
					[CRM_ADAPTER_DOMAINS.HubspotCrm, hs],
				]),
			inject: [SalesforceCrmAdapter, HubSpotCrmAdapter],
		},
		{
			// Per-provider auth strategy registry — sibling of CRM_PORT_REGISTRY.
			// CrmSyncFactory reads integration.provider and picks the matching
			// (adapter, authStrategy) pair at dispatch time. Before this existed,
			// the SyncCrmEntitiesUseCase provider baked in the SFDC auth strategy
			// statically, so a HubSpot trigger would have authenticated as SFDC.
			provide: CRM_AUTH_STRATEGY_REGISTRY,
			useFactory: (
				sfdcAuth: IAuthStrategy,
				hsAuth: HubSpotAuthStrategy,
			): Map<CrmAdapterDomain, IAuthStrategy> =>
				new Map<CrmAdapterDomain, IAuthStrategy>([
					[CRM_ADAPTER_DOMAINS.SalesforceCrm, sfdcAuth],
					[CRM_ADAPTER_DOMAINS.HubspotCrm, hsAuth],
				]),
			inject: [CRM_AUTH_STRATEGY, HubSpotAuthStrategy],
		},
		{
			provide: CRM_SYNC_V2_FLAG,
			useFactory: () => parseFlag(process.env.CRM_SYNC_V2, true),
		},
		{
			provide: SYNC_SUBSCRIPTION_STORE,
			useFactory: () => new StubSyncSubscriptionStore(),
		},
		{
			provide: LOOPBACK_FINGERPRINT_STORE,
			useFactory: () => new StubLoopbackFingerprintStore(),
		},
		{
			provide: CRM_TX_RUNNER,
			useFactory: (db: DrizzleClient) => createTransactionRunner(db),
			inject: [DRIZZLE],
		},

		// ── Per-integration sync dispatch ────────────────────────────
		// The factory (below) reads integration.provider at dispatch time
		// and builds a SyncCrmEntitiesUseCase configured with the correct
		// adapter + auth strategy. Previously this module exposed a
		// `SyncCrmEntitiesUseCase` provider with `adapter: sfdc` baked in;
		// that path is gone — any consumer that needs a sync must go
		// through the factory or the POST /crm/integrations/:id/sync
		// endpoint (which enqueues a `crm.sync.poll` job handled by
		// CrmSyncJob). The companion `WriteCrmFieldUseCase` and
		// `SyncCrmSchemaUseCase` providers were also dropped: nothing in
		// the DI graph injected them, and the smoke scripts in /scripts
		// that reference those classes instantiate directly with `new`,
		// so removing the providers is net-negative LOC with no runtime
		// impact. Follow-ups for a second factory covering the outbound
		// write path live in docs/post-crm-sync-followups.md.
		CrmSyncFactory,
		TriggerCrmSyncUseCase,
		CrmSyncJob,
	],
	exports: [
		CRM_PORT_REGISTRY,
		CRM_AUTH_STRATEGY_REGISTRY,
		CRM_SYNC_V2_FLAG,
		SYNC_SUBSCRIPTION_STORE,
		LOOPBACK_FINGERPRINT_STORE,
		CRM_AUTH_STRATEGY,
		SalesforceCrmAdapter,
		CrmSyncFactory,
		TriggerCrmSyncUseCase,
		SalesforceOAuthUseCase,
		HubSpotAuthStrategy,
		HubSpotCrmAdapter,
		HubSpotOAuthUseCase,
	],
	controllers: [
		SalesforceOAuthController,
		HubSpotOAuthController,
		CrmSyncTriggerController,
	],
})
export class CrmModule {}

function parseFlag(value: string | undefined, defaultValue: boolean): boolean {
	if (value === undefined) return defaultValue;
	return value === "true" || value === "1";
}

