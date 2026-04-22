import type {
  AuthResolveOptions,
  CrmCredentials,
  IAuthStrategy,
} from '@integrations/ports/crm.port';

export interface StubAuthStrategyOptions {
  /** Defaults to `process.env`. Tests inject a fixture. */
  env?: NodeJS.ProcessEnv;
}

/**
 * Reads SFDC credentials from env — dev-only placeholder.
 *
 * Real credential storage + OAuth refresh lands in Stack D (see task #22).
 * The stub lets B3 through B8 run end-to-end against a sandbox with a
 * manually-minted access token. `forceRefresh` is a no-op: if env says the
 * token is expired, the caller gets an error on the retry attempt too,
 * which is the correct behavior for a stub.
 *
 * Expects:
 *   SALESFORCE_ACCESS_TOKEN  — bearer token (required)
 *   SALESFORCE_INSTANCE_URL  — e.g. https://acme.my.salesforce.com (required)
 *   SALESFORCE_API_VERSION   — optional; defaults to 60.0
 */
// Dev/test fallback — CrmModule selects SalesforceAuthStrategy in prod when SFDC OAuth creds are present.
export class StubAuthStrategy implements IAuthStrategy {
  private readonly env: NodeJS.ProcessEnv;

  constructor(opts: StubAuthStrategyOptions = {}) {
    this.env = opts.env ?? process.env;
  }

  async resolve(
    _integrationId: string,
    _opts?: AuthResolveOptions,
  ): Promise<CrmCredentials> {
    const accessToken = this.env.SALESFORCE_ACCESS_TOKEN;
    const instanceUrl = this.env.SALESFORCE_INSTANCE_URL;
    if (!accessToken || !instanceUrl) {
      throw new Error(
        'StubAuthStrategy requires SALESFORCE_ACCESS_TOKEN and SALESFORCE_INSTANCE_URL in env',
      );
    }
    return {
      accessToken,
      instanceUrl,
      apiVersion: this.env.SALESFORCE_API_VERSION ?? '60.0',
    };
  }
}
