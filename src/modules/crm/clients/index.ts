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
