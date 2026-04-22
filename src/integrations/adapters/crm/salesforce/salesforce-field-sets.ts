import type { CrmEntityType } from '@integrations/ports/crm-types';

/**
 * Core SOQL fields pulled for each canonical entity. The adapter queries
 * these columns by default; additional customer-specific fields layer in
 * via the describe pass and the `fields` bag.
 *
 * Kept narrow intentionally — every field here corresponds 1:1 to a
 * property on the canonical model. Custom/unknown fields go through the
 * `fields` bag per ADR-8, not here.
 */
export const SALESFORCE_CORE_FIELDS: Record<CrmEntityType, readonly string[]> = {
  opportunity: [
    'Id',
    'Name',
    'StageName',
    'Amount',
    'CloseDate',
    'IsClosed',
    'IsWon',
    'OwnerId',
    'AccountId',
    'LastModifiedDate',
    'SystemModstamp',
  ],
  account: [
    'Id',
    'Name',
    'Website',
    'Industry',
    'Phone',
    'BillingStreet',
    'BillingCity',
    'BillingState',
    'BillingPostalCode',
    'BillingCountry',
    'ParentId',
    'LastModifiedDate',
    'SystemModstamp',
  ],
  contact: [
    'Id',
    'FirstName',
    'LastName',
    'Email',
    'AccountId',
    'LastModifiedDate',
    'SystemModstamp',
  ],
} as const;
