export {
  SalesforceCrmAdapter,
  DEFAULT_SALESFORCE_OBJECT_MAPPING,
} from './salesforce/salesforce-crm.adapter';
export type { SalesforceCrmAdapterOptions } from './salesforce/salesforce-crm.adapter';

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
} from './salesforce/salesforce-mapper';

export {
  toCanonicalOpportunity as hsToCanonicalOpportunity,
  toCanonicalAccount as hsToCanonicalAccount,
  toCanonicalContact as hsToCanonicalContact,
  toCanonicalOpportunityContactAssociations as hsToCanonicalOpportunityContactAssociations,
  toCrmFieldDescriptor as hsToCrmFieldDescriptor,
  buildStageLookup as hsBuildStageLookup,
} from './hubspot/hubspot-mapper';
export type { HubSpotStageLookup } from './hubspot/hubspot-mapper';

export { HubSpotCrmAdapter } from './hubspot/hubspot-crm.adapter';
export type { HubSpotCrmAdapterOptions } from './hubspot/hubspot-crm.adapter';
export { SalesforceRestClient } from './salesforce/clients/salesforce-rest.client';
export type {
  SalesforceRestClientOptions,
  QueryOptions,
} from './salesforce/clients/salesforce-rest.client';

export { SalesforceBulkClient } from './salesforce/clients/salesforce-bulk.client';
export type {
  SalesforceBulkClientOptions,
  CreateJobInput,
  BulkResult,
} from './salesforce/clients/salesforce-bulk.client';

export {
  SalesforceSessionExpiredError,
  SalesforceRateLimitError,
  SalesforceApiException,
  wrapJsforceError,
} from './salesforce/clients/salesforce-errors';

export type {
  SalesforceCredentials,
  ConnectionFactory,
  SalesforceRecord,
  SalesforceFieldDescriptor,
  SalesforceSaveResult,
  DescribeSObjectResult,
  DescribeGlobalResult,
} from './salesforce/clients/salesforce-types';

export { HubSpotRestClient, HubSpotApiError } from './hubspot/clients/hubspot-rest.client';
export type {
  HubSpotRestClientOptions,
  HubSpotDeal,
  HubSpotCompany,
  HubSpotContact,
  HubSpotPage,
  HubSpotSearchResult,
  HubSpotAssociationRef,
  HubSpotAssociationPage,
  HubSpotProperty,
  HubSpotPipeline,
  HubSpotPipelineStage,
  HubSpotTokenInfo,
} from './hubspot/clients/hubspot-rest.client';

export {
  HubSpotSessionExpiredError,
  HubSpotRateLimitError,
  HubSpotApiException,
  wrapHubSpotError,
} from './hubspot/clients/hubspot-errors';
