export { SalesforceRestClient } from './salesforce-rest.client';
export type {
  SalesforceRestClientOptions,
  QueryOptions,
} from './salesforce-rest.client';

export { SalesforceBulkClient } from './salesforce-bulk.client';
export type {
  SalesforceBulkClientOptions,
  CreateJobInput,
} from './salesforce-bulk.client';

export {
  SalesforceSessionExpiredError,
  SalesforceApiException,
} from './salesforce-errors';

export type {
  SalesforceCredentials,
  SalesforceRecord,
  SalesforceQueryResponse,
  SalesforceDescribeResponse,
  SalesforceDescribeGlobalResponse,
  SalesforceFieldDescriptor,
  SalesforceRecordTypeInfo,
  SalesforceChildRelationship,
  SalesforceCreateResponse,
  SalesforceApiError,
  BulkJob,
  BulkJobStatus,
  BulkJobState,
  BulkOperation,
  BulkResult,
} from './salesforce-types';
