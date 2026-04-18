/**
 * CRM port & canonical model surface (Stack B1).
 *
 * The entity graph, canonical models, and ICrmPort interface live here as the
 * domain contract. Provider adapters (Salesforce, HubSpot) implement ICrmPort
 * in their own modules. The NestJS CrmModule wiring lands in Stack B7.
 */
export type {
  CrmEntityType,
  CrmAssociationType,
  CrmSyncCursor,
} from './ports/crm-types';
export { CanonicalStageState } from './ports/crm-types';

export type {
  ICrmPort,
  IAuthStrategy,
  ISyncCapabilities,
  CrmCredentials,
  CanonicalCrmRecord,
  CanonicalCrmRecordFor,
  SyncResult,
  BackfillFilters,
  BackfillOptions,
  CrmSyncConfig,
} from './ports/crm.port';

export type {
  CanonicalOpportunity,
  CanonicalContact,
  CanonicalAccount,
  CanonicalAssociation,
  CanonicalPipeline,
  CanonicalStage,
  CanonicalRecordType,
  CrmFieldDescriptor,
  CrmPicklistValues,
} from './models';

export {
  CRM_ENTITY_GRAPH,
  type CrmEntityGraph,
  type CrmGraphEdge,
  type CrmObjectMapping,
} from './graph/crm-entity-graph';

export {
  CRM_ADAPTER_DOMAINS,
  type CrmAdapterDomain,
} from './constants/adapter-domains';

// ── Provider clients (B2) ────────────────────────────────────────
export {
  SalesforceRestClient,
  SalesforceBulkClient,
  SalesforceSessionExpiredError,
  SalesforceApiException,
} from './clients';
export type {
  SalesforceRestClientOptions,
  QueryOptions,
  SalesforceBulkClientOptions,
  CreateJobInput,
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
} from './clients';
