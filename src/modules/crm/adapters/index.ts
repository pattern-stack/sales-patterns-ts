export {
  SalesforceCrmAdapter,
  DEFAULT_SALESFORCE_OBJECT_MAPPING,
} from './salesforce-crm.adapter';
export type { SalesforceCrmAdapterOptions } from './salesforce-crm.adapter';

export {
  toCanonicalOpportunity,
  toCanonicalAccount,
  toCanonicalContact,
  toCanonicalOpportunityContactAssociation,
  toCrmFieldDescriptor,
  toCrmPicklistValues,
  toCanonicalRecordTypes,
  suggestCanonicalState,
  SALESFORCE_CORE_FIELDS,
} from './salesforce-mapper';
