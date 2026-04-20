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

export {
  toCanonicalOpportunity as hsToCanonicalOpportunity,
  toCanonicalAccount as hsToCanonicalAccount,
  toCanonicalContact as hsToCanonicalContact,
  toCanonicalOpportunityContactAssociations as hsToCanonicalOpportunityContactAssociations,
  toCrmFieldDescriptor as hsToCrmFieldDescriptor,
  buildStageLookup as hsBuildStageLookup,
} from './hubspot-mapper';
export type { HubSpotStageLookup } from './hubspot-mapper';

export { HubSpotCrmAdapter } from './hubspot-crm.adapter';
export type { HubSpotCrmAdapterOptions } from './hubspot-crm.adapter';
