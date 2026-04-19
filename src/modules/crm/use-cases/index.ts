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
