import type { CrmEntityType } from '../ports/crm-types';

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
    'RecordTypeId',
    'LastModifiedDate',
    'SystemModstamp',
  ],
  account: [
    'Id',
    'Name',
    'Website',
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
