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
  AuthResolveOptions,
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

// ── Auth (B3) ────────────────────────────────────────────────────
export { StubAuthStrategy } from './auth';
export type { StubAuthStrategyOptions } from './auth';

// ── Salesforce adapter (B3) ──────────────────────────────────────
export {
  SalesforceCrmAdapter,
  DEFAULT_SALESFORCE_OBJECT_MAPPING,
  toCanonicalOpportunity,
  toCanonicalAccount,
  toCanonicalContact,
  toCanonicalOpportunityContactAssociation,
  toCrmFieldDescriptor,
  toCrmPicklistValues,
  toCanonicalRecordTypes,
  suggestCanonicalState,
  SALESFORCE_CORE_FIELDS,
} from './adapters';
export type { SalesforceCrmAdapterOptions } from './adapters';

// ── Sync use case + deps (B4) ────────────────────────────────────
export {
  SyncCrmEntitiesUseCase,
  canonicalToOpportunityWrite,
  canonicalToAccountWrite,
  canonicalToContactWrite,
  isOpportunityContactAssociation,
} from './use-cases';
export type {
  SyncCrmEntitiesInput,
  SyncCrmEntitiesResult,
  SyncCrmEntitiesUseCaseOptions,
  OpportunitySyncPort,
  AccountSyncPort,
  ContactSyncPort,
  FieldValueSyncPort,
  OpportunityContactAssociationSyncPort,
  TransactionRunner,
  OpportunityWriteInput,
  AccountWriteInput,
  ContactWriteInput,
} from './use-cases';
export {
  StubSyncSubscriptionStore,
  type ISyncSubscriptionStore,
} from './subscriptions';
export { withAuthRetry } from './auth/with-auth-retry';
export { topologicalSort } from './graph/topological-sort';

// ── Write use case + loopback (B5) ───────────────────────────────
export {
  WriteCrmFieldUseCase,
  isOwnEcho,
} from './use-cases';
export type {
  CreateInput,
  UpdateInput,
  UpdateManyInput,
  WriteCrmFieldUseCaseOptions,
} from './use-cases';
export {
  StubLoopbackFingerprintStore,
  fingerprintFields,
} from './loopback';
export type {
  ILoopbackFingerprintStore,
  LoopbackFingerprint,
  StubLoopbackFingerprintStoreOptions,
} from './loopback';

// ── Schema sync use case (B6) ────────────────────────────────────
export {
  SyncCrmSchemaUseCase,
  descriptorToFieldDefinition,
  mapFieldDataType,
} from './use-cases';
export type {
  SyncCrmSchemaInput,
  SyncCrmSchemaResult,
  SyncCrmSchemaUseCaseOptions,
  FieldDataType,
  FieldDefinitionUpsertInput,
  FieldDefinitionSyncPort,
  PipelineSyncPort,
  StageSyncPort,
  RecordTypeSyncPort,
} from './use-cases';

// ── Module + wiring (B7) ─────────────────────────────────────────
export { CrmModule } from './crm.module';
export {
  CRM_PORT_REGISTRY,
  CRM_SYNC_V2_FLAG,
  SYNC_SUBSCRIPTION_STORE,
  LOOPBACK_FINGERPRINT_STORE,
  CRM_AUTH_STRATEGY,
  CRM_TX_RUNNER,
  STUB_PROVIDER,
} from './wiring/constants';
