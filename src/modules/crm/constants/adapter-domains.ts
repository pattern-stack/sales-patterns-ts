/**
 * ADAPTER_DOMAINS registry entries for CRM adapters.
 *
 * Each domain is a stable string identifier used by ProviderRegistry to
 * dispatch ICrmPort implementations at runtime. Stack B3 wires the Salesforce
 * adapter; HubSpot is the Stack 3 fast-follow.
 */
export const CRM_ADAPTER_DOMAINS = {
  SalesforceCrm: 'salesforce-crm',
  HubspotCrm: 'hubspot-crm',
} as const;

export type CrmAdapterDomain =
  (typeof CRM_ADAPTER_DOMAINS)[keyof typeof CRM_ADAPTER_DOMAINS];
