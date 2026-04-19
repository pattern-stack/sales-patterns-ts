export { StubAuthStrategy } from './stub-auth.strategy';
export type { StubAuthStrategyOptions } from './stub-auth.strategy';

export {
  SalesforceAuthStrategy,
  IntegrationBrokenError,
} from './salesforce-auth.strategy';
export type { SalesforceAuthStrategyOptions } from './salesforce-auth.strategy';

export {
  SALESFORCE_OAUTH_CONFIG,
  loadSalesforceOAuthConfigFromEnv,
} from './salesforce-oauth-config';
export type { SalesforceOAuthConfig } from './salesforce-oauth-config';

export { withAuthRetry } from './with-auth-retry';
