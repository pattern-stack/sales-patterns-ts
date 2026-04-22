/**
 * Salesforce CRM adapter module.
 *
 * Packages everything a Salesforce integration needs: OAuth config + redirects,
 * OAuth state store, OAuth use case + controller, auth strategy, and the
 * CrmPort adapter itself. Imports `IntegrationsModule` for the
 * `IntegrationService` + `RefreshIntegrationUseCase` + `ConnectIntegrationUseCase`
 * dependencies.
 *
 * Consumers (e.g. `CrmModule`) import this module and wire the adapter into
 * their own `CRM_PORT_REGISTRY`. The `CRM_AUTH_STRATEGY` choice (real vs stub)
 * lives here — consumers override via re-providing the token if needed.
 */
import { Module } from '@nestjs/common';
import { IntegrationService } from '@modules/integrations/integration.service';
import { IntegrationsModule } from '@modules/integrations/integrations.module';
import { ConnectIntegrationUseCase } from '@modules/integrations/use-cases/connect-integration.use-case';
import { RefreshIntegrationUseCase } from '@modules/integrations/use-cases/refresh-integration.use-case';
import {
  InMemoryOAuthStateStore,
  OAUTH_STATE_STORE,
} from '@integrations/auth/shared/oauth-state.store';
import { StubAuthStrategy } from '@integrations/auth/stub/stub-auth.strategy';
import type { IAuthStrategy } from '@integrations/ports/crm.port';

import { SalesforceCrmAdapter } from './salesforce-crm.adapter';
import { SalesforceAuthStrategy } from './auth/salesforce-auth.strategy';
import {
  loadSalesforceOAuthConfigFromEnv,
  SALESFORCE_OAUTH_CONFIG,
  type SalesforceOAuthConfig,
} from './auth/salesforce-oauth-config';
import { SalesforceOAuthController } from './auth/salesforce-oauth.controller';
import {
  CRM_OAUTH_SUCCESS_REDIRECT,
  SALESFORCE_OAUTH_REDIRECT,
  SalesforceOAuthUseCase,
  type SalesforceOAuthRedirects,
} from './auth/salesforce-oauth.use-case';

export const SALESFORCE_AUTH_STRATEGY = Symbol.for('SALESFORCE_AUTH_STRATEGY');

function isRealAuthConfigured(): boolean {
  return Boolean(
    process.env.SALESFORCE_CLIENT_ID && process.env.SALESFORCE_CLIENT_SECRET,
  );
}

@Module({
  imports: [IntegrationsModule],
  controllers: [SalesforceOAuthController],
  providers: [
    {
      provide: SALESFORCE_OAUTH_CONFIG,
      useFactory: (): SalesforceOAuthConfig => {
        if (!isRealAuthConfigured()) {
          return {
            clientId: 'dev-placeholder',
            clientSecret: 'dev-placeholder',
            authDomain:
              process.env.SALESFORCE_AUTH_DOMAIN ?? 'login.salesforce.com',
            apiVersion: process.env.SALESFORCE_API_VERSION ?? '60.0',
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
          'http://localhost:3000/crm/oauth/salesforce/callback',
        successRedirect:
          process.env.CRM_OAUTH_SUCCESS_REDIRECT ?? '/integrations',
      }),
    },
    {
      provide: OAUTH_STATE_STORE,
      useFactory: () => new InMemoryOAuthStateStore(),
    },
    {
      provide: SALESFORCE_AUTH_STRATEGY,
      useFactory: (
        integrationService: IntegrationService,
        refreshUseCase: RefreshIntegrationUseCase,
        config: SalesforceOAuthConfig,
      ): IAuthStrategy => {
        if (!isRealAuthConfigured()) {
          return new StubAuthStrategy();
        }
        return new SalesforceAuthStrategy({
          integrationService,
          refreshUseCase,
          config,
        });
      },
      inject: [
        IntegrationService,
        RefreshIntegrationUseCase,
        SALESFORCE_OAUTH_CONFIG,
      ],
    },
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
    {
      provide: SalesforceCrmAdapter,
      useFactory: (authStrategy: IAuthStrategy) =>
        new SalesforceCrmAdapter({ authStrategy }),
      inject: [SALESFORCE_AUTH_STRATEGY],
    },
  ],
  exports: [
    SALESFORCE_OAUTH_CONFIG,
    SALESFORCE_OAUTH_REDIRECT,
    SALESFORCE_AUTH_STRATEGY,
    OAUTH_STATE_STORE,
    SalesforceCrmAdapter,
    SalesforceOAuthUseCase,
  ],
})
export class SalesforceAdapterModule {}
