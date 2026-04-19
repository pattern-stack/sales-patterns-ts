/**
 * CRM port & canonical model surface (Stack B1) + Salesforce clients (B2).
 *
 * The entity graph, canonical models, and ICrmPort interface define the
 * domain contract. Provider adapters (Salesforce B3, HubSpot Stack 3)
 * implement ICrmPort in their own modules and consume the thin clients.
 * The NestJS CrmModule wiring lands in Stack B7.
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
  SalesforceRateLimitError,
  SalesforceApiException,
  wrapJsforceError,
} from './clients';
export type {
  SalesforceRestClientOptions,
  QueryOptions,
  SalesforceBulkClientOptions,
  CreateJobInput,
  BulkResult,
  SalesforceCredentials,
  ConnectionFactory,
  SalesforceRecord,
  SalesforceFieldDescriptor,
  SalesforceSaveResult,
  DescribeSObjectResult,
  DescribeGlobalResult,
} from './clients';
