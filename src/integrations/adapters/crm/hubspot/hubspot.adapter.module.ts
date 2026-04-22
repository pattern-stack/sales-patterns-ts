/**
 * HubSpot CRM adapter module.
 *
 * Mirror of SalesforceAdapterModule: OAuth config + state store, auth strategy,
 * OAuth use case + controller, and the CrmPort adapter. Reuses the shared
 * OAUTH_STATE_STORE from @integrations/auth/shared — when both SFDC and
 * HubSpot modules are imported by the same CrmModule the provider resolves
 * once (NestJS deduplicates by token).
 *
 * HubSpot differs from SFDC in that its OAuth token refresh requires
 * `redirect_uri` in the body (SFDC does not) — `HUBSPOT_OAUTH_CONFIG` carries
 * that through.
 */
import { Module } from '@nestjs/common';
import { FieldDefinitionService } from '@modules/field_definitions/field_definition.service';
import { FieldDefinitionsModule } from '@modules/field_definitions/field_definitions.module';
import { IntegrationService } from '@modules/integrations/integration.service';
import { IntegrationsModule } from '@modules/integrations/integrations.module';
import { ConnectIntegrationUseCase } from '@modules/integrations/use-cases/connect-integration.use-case';
import { RefreshIntegrationUseCase } from '@modules/integrations/use-cases/refresh-integration.use-case';
import {
  InMemoryOAuthStateStore,
  OAUTH_STATE_STORE,
} from '@integrations/auth/shared/oauth-state.store';

import { HubSpotCrmAdapter } from './hubspot-crm.adapter';
import { HubSpotAuthStrategy } from './auth/hubspot-auth.strategy';
import {
  DEFAULT_HUBSPOT_SCOPES,
  HUBSPOT_OAUTH_CONFIG,
  type HubSpotOAuthConfig,
} from './auth/hubspot-oauth-config';
import { HubSpotOAuthController } from './auth/hubspot-oauth.controller';
import {
  HUBSPOT_OAUTH_SUCCESS_REDIRECT,
  HubSpotOAuthUseCase,
  type HubSpotOAuthRedirects,
} from './auth/hubspot-oauth.use-case';

@Module({
  imports: [IntegrationsModule, FieldDefinitionsModule],
  controllers: [HubSpotOAuthController],
  providers: [
    {
      provide: HUBSPOT_OAUTH_CONFIG,
      useFactory: (): HubSpotOAuthConfig => {
        const clientId = process.env.HUBSPOT_CLIENT_ID ?? 'dev-placeholder';
        const clientSecret =
          process.env.HUBSPOT_CLIENT_SECRET ?? 'dev-placeholder';
        const redirectUri =
          process.env.HUBSPOT_REDIRECT_URI ??
          'http://localhost:9000/crm/oauth/hubspot/callback';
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
          process.env.CRM_OAUTH_SUCCESS_REDIRECT ?? '/integrations',
      }),
    },
    {
      provide: OAUTH_STATE_STORE,
      useFactory: () => new InMemoryOAuthStateStore(),
    },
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
  ],
  exports: [
    HUBSPOT_OAUTH_CONFIG,
    HUBSPOT_OAUTH_SUCCESS_REDIRECT,
    OAUTH_STATE_STORE,
    HubSpotAuthStrategy,
    HubSpotCrmAdapter,
    HubSpotOAuthUseCase,
  ],
})
export class HubSpotAdapterModule {}
