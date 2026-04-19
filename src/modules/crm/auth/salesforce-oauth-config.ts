/**
 * Salesforce OAuth app configuration — supplied via env vars at module
 * registration time. Separate from IAuthStrategy so the strategy stays
 * testable without reaching into process.env.
 *
 * Env vars:
 *   SALESFORCE_CLIENT_ID        — connected-app consumer key
 *   SALESFORCE_CLIENT_SECRET    — connected-app consumer secret
 *   SALESFORCE_AUTH_DOMAIN      — 'login.salesforce.com' (prod, default) or
 *                                 'test.salesforce.com' (sandbox)
 */
export interface SalesforceOAuthConfig {
  clientId: string;
  clientSecret: string;
  /** Defaults to 'login.salesforce.com'. */
  authDomain: string;
  /** Default API version for credentials. Defaults to '60.0'. */
  apiVersion: string;
}

/** DI token for SalesforceOAuthConfig. */
export const SALESFORCE_OAUTH_CONFIG = Symbol.for('SALESFORCE_OAUTH_CONFIG');

export function loadSalesforceOAuthConfigFromEnv(
  env: NodeJS.ProcessEnv = process.env,
): SalesforceOAuthConfig {
  const clientId = env.SALESFORCE_CLIENT_ID;
  const clientSecret = env.SALESFORCE_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    throw new Error(
      'SALESFORCE_CLIENT_ID and SALESFORCE_CLIENT_SECRET must be set for the real auth strategy',
    );
  }
  return {
    clientId,
    clientSecret,
    authDomain: env.SALESFORCE_AUTH_DOMAIN ?? 'login.salesforce.com',
    apiVersion: env.SALESFORCE_API_VERSION ?? '60.0',
  };
}
