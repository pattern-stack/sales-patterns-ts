export {
  SyncCrmEntitiesUseCase,
  type SyncCrmEntitiesInput,
  type SyncCrmEntitiesResult,
  type SyncCrmEntitiesUseCaseOptions,
} from './sync-crm-entities.use-case';

export type {
  OpportunitySyncPort,
  AccountSyncPort,
  ContactSyncPort,
  FieldValueSyncPort,
  OpportunityContactAssociationSyncPort,
  TransactionRunner,
  OpportunityWriteInput,
  AccountWriteInput,
  ContactWriteInput,
} from './sync-crm-entities.contracts';

export {
  canonicalToOpportunityWrite,
  canonicalToAccountWrite,
  canonicalToContactWrite,
  isOpportunityContactAssociation,
} from './sync-crm-entities.contracts';

export {
  WriteCrmFieldUseCase,
  isOwnEcho,
  type CreateInput,
  type UpdateInput,
  type UpdateManyInput,
  type WriteCrmFieldUseCaseOptions,
} from './write-crm-field.use-case';

export {
  SyncCrmSchemaUseCase,
  type SyncCrmSchemaInput,
  type SyncCrmSchemaResult,
  type SyncCrmSchemaUseCaseOptions,
} from './sync-crm-schema.use-case';

export {
  descriptorToFieldDefinition,
  mapFieldDataType,
  type FieldDataType,
  type FieldDefinitionUpsertInput,
  type FieldDefinitionSyncPort,
  type PipelineSyncPort,
  type StageSyncPort,
  type RecordTypeSyncPort,
} from './sync-crm-schema.contracts';
