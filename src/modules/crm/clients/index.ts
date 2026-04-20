export { SalesforceRestClient } from './salesforce-rest.client';
export type {
  SalesforceRestClientOptions,
  QueryOptions,
} from './salesforce-rest.client';

export { SalesforceBulkClient } from './salesforce-bulk.client';
export type {
  SalesforceBulkClientOptions,
  CreateJobInput,
  BulkResult,
} from './salesforce-bulk.client';

export {
  SalesforceSessionExpiredError,
  SalesforceRateLimitError,
  SalesforceApiException,
  wrapJsforceError,
} from './salesforce-errors';

export type {
  SalesforceCredentials,
  ConnectionFactory,
  SalesforceRecord,
  SalesforceFieldDescriptor,
  SalesforceSaveResult,
  DescribeSObjectResult,
  DescribeGlobalResult,
} from './salesforce-types';

export { HubSpotRestClient, HubSpotApiError } from './hubspot-rest.client';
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
} from './hubspot-rest.client';

export {
  HubSpotSessionExpiredError,
  HubSpotRateLimitError,
  HubSpotApiException,
  wrapHubSpotError,
} from './hubspot-errors';
