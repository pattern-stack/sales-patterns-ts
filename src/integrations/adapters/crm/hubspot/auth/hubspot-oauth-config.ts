/**
 * HubSpot OAuth configuration (mirrors SalesforceOAuthConfig).
 *
 * Read from env at module boot. Unlike SFDC (where `authDomain` differs between
 * prod and sandbox), HubSpot has a single fixed endpoint surface
 * (`api.hubapi.com` + `app.hubspot.com`) — so no `authDomain` field. Dev
 * sandbox, marketplace app, or private app all hit the same URLs.
 */
export interface HubSpotOAuthConfig {
  clientId: string;
  clientSecret: string;
  /**
   * Registered on the HubSpot app. HubSpot requires this in the refresh body
   * (SFDC does not) — passing it through the strategy keeps token refresh
   * configuration-driven.
   */
  redirectUri: string;
  /**
   * Scopes to request on the authorize URL. Space-separated in the query
   * string per OAuth2 convention.
   */
  scopes: string[];
}

export const HUBSPOT_OAUTH_CONFIG = Symbol.for('HUBSPOT_OAUTH_CONFIG');

/**
 * Default scope set registered with the HubSpot app (sales-patterns).
 *
 * Matches the authorize URL HubSpot accepted when the app was created on
 * 2026-04-20. If scopes change on the HubSpot side, update this array — the
 * app install flow requires matching scopes or HubSpot rejects with 400.
 */
export const DEFAULT_HUBSPOT_SCOPES = [
  'oauth',
  'crm.objects.contacts.read',
  'crm.objects.contacts.write',
  'crm.objects.companies.read',
  'crm.objects.companies.write',
  'crm.objects.deals.read',
  'crm.objects.deals.write',
  'crm.schemas.contacts.read',
  'crm.schemas.contacts.write',
  'crm.schemas.companies.read',
  'crm.schemas.companies.write',
  'crm.schemas.deals.read',
  'crm.schemas.deals.write',
];
