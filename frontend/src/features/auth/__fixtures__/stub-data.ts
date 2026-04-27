/**
 * Stub fixtures for the auth feature hooks.
 *
 * Returned synchronously by the `use-*` hooks while the backend
 * `IntegrationsModule` is still being built. Cutover = swap hook bodies to
 * `useQuery` calls; these fixtures stay around for tests + showcase pages.
 *
 * Provider strings live ONLY here and in `provider-registry.ts` per
 * `specs/auth/README.md` hard rules.
 */

import type { IntegrationDetail, IntegrationSummary } from "../types";

export const STUB_INTEGRATIONS: IntegrationSummary[] = [
  {
    id: "int_01HVXZ4P1RM3K8AZ7Y2R8HQS6Q",
    provider: "salesforce-crm",
    status: "connected",
    externalAccountLabel: "tempo.my.salesforce.com",
    lastRefreshedAt: "2026-04-26T17:42:11.000Z",
    scopeCount: 4,
    connectedAt: "2026-04-20T14:32:00.000Z",
    connectedByEmail: "doug@findtempo.co",
  },
  {
    id: "int_01HVXZ5T9C2H6E0B1V8ZK4TY7M",
    provider: "hubspot-crm",
    status: "requires_reauth",
    externalAccountLabel: "Findtempo (343182496)",
    lastRefreshedAt: "2026-04-25T22:08:54.000Z",
    scopeCount: 6,
    connectedAt: "2026-04-22T10:15:00.000Z",
    connectedByEmail: "doug@findtempo.co",
  },
  {
    id: "int_01HVXZ6X5N7P2D9C3R5JK1WAY8",
    provider: "salesforce-crm",
    status: "disconnected",
    externalAccountLabel: undefined,
    lastRefreshedAt: null,
    scopeCount: 0,
  },
  {
    id: "int_01HVXZ7Y8B4F6G2J5L9MN3QR0V",
    provider: "hubspot-crm",
    status: "refreshing",
    externalAccountLabel: "Acme Sandbox (24910044)",
    lastRefreshedAt: "2026-04-26T17:55:02.000Z",
    scopeCount: 6,
    connectedAt: "2026-04-24T09:01:00.000Z",
    connectedByEmail: "ops@findtempo.co",
  },
];

const SALESFORCE_DETAIL: IntegrationDetail = {
  ...STUB_INTEGRATIONS[0],
  authMethod: "connected_app",
  revision: 7,
  scopes: [
    { key: "api", label: "Read & write CRM data", icon: "Pencil", granted: true },
    { key: "refresh_token", label: "Stay connected (refresh token)", icon: "RefreshCw", granted: true },
    { key: "read_objects", label: "Read accounts, opportunities, contacts", icon: "Eye", granted: true },
    { key: "bulk_query", label: "Bulk query for backfills", icon: "Database", granted: true },
  ],
};

const HUBSPOT_REAUTH_DETAIL: IntegrationDetail = {
  ...STUB_INTEGRATIONS[1],
  authMethod: "oauth2",
  revision: 12,
  scopes: [
    { key: "crm.objects.deals.read", label: "Read deals", icon: "Eye", granted: true },
    { key: "crm.objects.companies.read", label: "Read companies", icon: "Eye", granted: true },
    { key: "crm.objects.contacts.read", label: "Read contacts", icon: "Eye", granted: true },
    { key: "crm.schemas.deals.read", label: "Read deal schemas", icon: "Database", granted: true },
    { key: "oauth", label: "Stay connected (refresh token)", icon: "RefreshCw", granted: false },
    { key: "crm.objects.owners.read", label: "Read owner assignments", icon: "Calendar", granted: true },
  ],
};

const SALESFORCE_DISCONNECTED_DETAIL: IntegrationDetail = {
  ...STUB_INTEGRATIONS[2],
  authMethod: "connected_app",
  revision: 0,
  // Disconnected integrations preserve their last-known scope set so the
  // user can see what reconnecting will re-grant. `granted: false` on every
  // entry surfaces them as pending in `<ScopeList>` (hatched chips).
  scopes: [
    { key: "api", label: "Read & write CRM data", icon: "Pencil", granted: false },
    { key: "refresh_token", label: "Stay connected (refresh token)", icon: "RefreshCw", granted: false },
    { key: "read_objects", label: "Read accounts, opportunities, contacts", icon: "Eye", granted: false },
    { key: "bulk_query", label: "Bulk query for backfills", icon: "Database", granted: false },
  ],
};

const HUBSPOT_REFRESHING_DETAIL: IntegrationDetail = {
  ...STUB_INTEGRATIONS[3],
  authMethod: "oauth2",
  revision: 3,
  scopes: [
    { key: "crm.objects.deals.read", label: "Read deals", icon: "Eye", granted: true },
    { key: "crm.objects.companies.read", label: "Read companies", icon: "Eye", granted: true },
    { key: "crm.objects.contacts.read", label: "Read contacts", icon: "Eye", granted: true },
    { key: "crm.schemas.deals.read", label: "Read deal schemas", icon: "Database", granted: true },
    { key: "oauth", label: "Stay connected (refresh token)", icon: "RefreshCw", granted: true },
    { key: "crm.objects.owners.read", label: "Read owner assignments", icon: "Calendar", granted: true },
  ],
};

export const STUB_INTEGRATION_DETAILS: Record<string, IntegrationDetail> = {
  [SALESFORCE_DETAIL.id]: SALESFORCE_DETAIL,
  [HUBSPOT_REAUTH_DETAIL.id]: HUBSPOT_REAUTH_DETAIL,
  [SALESFORCE_DISCONNECTED_DETAIL.id]: SALESFORCE_DISCONNECTED_DETAIL,
  [HUBSPOT_REFRESHING_DETAIL.id]: HUBSPOT_REFRESHING_DETAIL,
};
