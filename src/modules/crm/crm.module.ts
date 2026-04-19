import { Module } from '@nestjs/common';
import { DatabaseModule } from '@shared/database/database.module';
import { DRIZZLE } from '@shared/constants/tokens';
import type { DrizzleClient } from '@shared/types/drizzle';

import { AccountsModule } from '@modules/accounts/accounts.module';
import { AccountRepository } from '@modules/accounts/account.repository';
import { AccountService } from '@modules/accounts/account.service';
import { ContactsModule } from '@modules/contacts/contacts.module';
import { ContactRepository } from '@modules/contacts/contact.repository';
import { ContactService } from '@modules/contacts/contact.service';
import { OpportunitiesModule } from '@modules/opportunities/opportunities.module';
import { OpportunityRepository } from '@modules/opportunities/opportunity.repository';
import { OpportunityService } from '@modules/opportunities/opportunity.service';
import { FieldDefinitionsModule } from '@modules/field_definitions/field_definitions.module';
import { FieldDefinitionRepository } from '@modules/field_definitions/field_definition.repository';
import { FieldDefinitionService } from '@modules/field_definitions/field_definition.service';
import { FieldValuesModule } from '@modules/field_values/field_values.module';
import { FieldValueService } from '@modules/field_values/field_value.service';
import { PipelinesModule } from '@modules/pipelines/pipelines.module';
import { PipelineRepository } from '@modules/pipelines/pipeline.repository';
import { PipelineService } from '@modules/pipelines/pipeline.service';
import { StagesModule } from '@modules/stages/stages.module';
import { StageRepository } from '@modules/stages/stage.repository';
import { StageService } from '@modules/stages/stage.service';
import { RecordTypesModule } from '@modules/record_types/record_types.module';
import { RecordTypeRepository } from '@modules/record_types/record_type.repository';
import { RecordTypeService } from '@modules/record_types/record_type.service';
import { OpportunityContactsModule } from '@modules/opportunity_contacts/opportunity_contacts.module';
import { OpportunityContactRepository } from '@modules/opportunity_contacts/opportunity_contact.repository';
import { OpportunityContactService } from '@modules/opportunity_contacts/opportunity_contact.service';

import { SalesforceCrmAdapter } from './adapters';
import { StubAuthStrategy } from './auth';
import { StubLoopbackFingerprintStore } from './loopback';
import { StubSyncSubscriptionStore } from './subscriptions';
import { SyncCrmEntitiesUseCase } from './use-cases/sync-crm-entities.use-case';
import { SyncCrmSchemaUseCase } from './use-cases/sync-crm-schema.use-case';
import { WriteCrmFieldUseCase } from './use-cases/write-crm-field.use-case';
import type { IAuthStrategy, ICrmPort } from './ports/crm.port';
import type { CrmAdapterDomain } from './constants/adapter-domains';
import {
  CRM_AUTH_STRATEGY,
  CRM_PORT_REGISTRY,
  CRM_SYNC_V2_FLAG,
  CRM_TX_RUNNER,
  LOOPBACK_FINGERPRINT_STORE,
  STUB_PROVIDER,
  SYNC_SUBSCRIPTION_STORE,
} from './wiring/constants';
import {
  createAccountSyncPort,
  createContactSyncPort,
  createFieldValueSyncPort,
  createOpportunitySyncPort,
  createTransactionRunner,
} from './wiring/entity-sync-ports';
import { createOpportunityContactAssociationSyncPort } from './wiring/association-sync-port';
import {
  createFieldDefinitionSyncPort,
  createPipelineSyncPort,
  createRecordTypeSyncPort,
  createStageSyncPort,
} from './wiring/schema-sync-ports';

/**
 * CRM sync engine — NestJS wiring surface (Stack B7).
 *
 * Registers:
 * - Stub auth strategy (real SalesforceAuthStrategy lands in Stack D, task #22)
 * - Salesforce adapter + CRM_PORT_REGISTRY keyed by ADAPTER_DOMAINS
 * - CRM_SYNC_V2 feature flag (env-driven, default true during migration)
 * - Shared stubs for subscription cursors + loopback fingerprints — singletons
 *   so SyncCrmEntitiesUseCase (inbound) and WriteCrmFieldUseCase (outbound)
 *   consult the same fingerprint map
 * - Sync ports: factory-function adapters from real codegen services to the
 *   narrow B4/B5/B6 port interfaces
 *
 * The CrmModule imports every CRM entity module rather than re-wiring their
 * providers, so repository/service lifecycles stay owned by their home module.
 *
 * Hardcoded provider = salesforce-crm (see STUB_PROVIDER). Per-integration
 * dispatch lands with the integrations entity in Stack D (task #22).
 */
@Module({
  imports: [
    DatabaseModule,
    AccountsModule,
    ContactsModule,
    OpportunitiesModule,
    FieldDefinitionsModule,
    FieldValuesModule,
    PipelinesModule,
    StagesModule,
    RecordTypesModule,
    OpportunityContactsModule,
  ],
  providers: [
    SalesforceCrmAdapter,
    {
      provide: CRM_AUTH_STRATEGY,
      useFactory: (): IAuthStrategy => new StubAuthStrategy(),
    },
    // Wire the adapter's authStrategy from the DI-provided stub. Required
    // because SalesforceCrmAdapter's constructor options expect it.
    {
      provide: SalesforceCrmAdapter,
      useFactory: (authStrategy: IAuthStrategy) =>
        new SalesforceCrmAdapter({ authStrategy }),
      inject: [CRM_AUTH_STRATEGY],
    },
    {
      provide: CRM_PORT_REGISTRY,
      useFactory: (sfdc: SalesforceCrmAdapter) =>
        new Map<CrmAdapterDomain, ICrmPort>([[STUB_PROVIDER, sfdc]]),
      inject: [SalesforceCrmAdapter],
    },
    {
      provide: CRM_SYNC_V2_FLAG,
      useFactory: () => parseFlag(process.env.CRM_SYNC_V2, true),
    },
    {
      provide: SYNC_SUBSCRIPTION_STORE,
      useFactory: () => new StubSyncSubscriptionStore(),
    },
    {
      provide: LOOPBACK_FINGERPRINT_STORE,
      useFactory: () => new StubLoopbackFingerprintStore(),
    },
    {
      provide: CRM_TX_RUNNER,
      useFactory: (db: DrizzleClient) => createTransactionRunner(db),
      inject: [DRIZZLE],
    },

    // ── Sync ports — factory adapters from real services ─────────
    {
      provide: SyncCrmEntitiesUseCase,
      useFactory: (
        authStrategy: IAuthStrategy,
        sfdc: SalesforceCrmAdapter,
        subscriptions: StubSyncSubscriptionStore,
        fingerprints: StubLoopbackFingerprintStore,
        db: DrizzleClient,
        opportunities: OpportunityService,
        oppRepo: OpportunityRepository,
        accounts: AccountService,
        accountRepo: AccountRepository,
        contacts: ContactService,
        contactRepo: ContactRepository,
        fieldDefRepoSync: FieldDefinitionRepository,
        fieldValues: FieldValueService,
        oppContact: OpportunityContactService,
        oppContactRepo: OpportunityContactRepository,
      ) =>
        new SyncCrmEntitiesUseCase({
          adapter: sfdc,
          authStrategy,
          subscriptions,
          fingerprints,
          tx: createTransactionRunner(db),
          opportunities: createOpportunitySyncPort(opportunities, oppRepo),
          accounts: createAccountSyncPort(accounts, accountRepo),
          contacts: createContactSyncPort(contacts, contactRepo),
          fieldValues: createFieldValueSyncPort(fieldValues, fieldDefRepoSync, db),
          opportunityContacts: createOpportunityContactAssociationSyncPort(
            oppContact,
            oppContactRepo,
            oppRepo,
            contactRepo,
          ),
        }),
      inject: [
        CRM_AUTH_STRATEGY,
        SalesforceCrmAdapter,
        SYNC_SUBSCRIPTION_STORE,
        LOOPBACK_FINGERPRINT_STORE,
        DRIZZLE,
        OpportunityService,
        OpportunityRepository,
        AccountService,
        AccountRepository,
        ContactService,
        ContactRepository,
        FieldDefinitionRepository,
        FieldValueService,
        OpportunityContactService,
        OpportunityContactRepository,
      ],
    },
    {
      provide: WriteCrmFieldUseCase,
      useFactory: (
        authStrategy: IAuthStrategy,
        sfdc: SalesforceCrmAdapter,
        fingerprints: StubLoopbackFingerprintStore,
      ) =>
        new WriteCrmFieldUseCase({
          adapter: sfdc,
          authStrategy,
          fingerprints,
        }),
      inject: [CRM_AUTH_STRATEGY, SalesforceCrmAdapter, LOOPBACK_FINGERPRINT_STORE],
    },
    {
      provide: SyncCrmSchemaUseCase,
      useFactory: (
        authStrategy: IAuthStrategy,
        sfdc: SalesforceCrmAdapter,
        fieldDef: FieldDefinitionService,
        fieldDefRepo: FieldDefinitionRepository,
        pipelines: PipelineService,
        pipelineRepo: PipelineRepository,
        stages: StageService,
        stageRepo: StageRepository,
        recordTypes: RecordTypeService,
        recordTypeRepo: RecordTypeRepository,
      ) =>
        new SyncCrmSchemaUseCase({
          adapter: sfdc,
          authStrategy,
          fieldDefinitions: createFieldDefinitionSyncPort(fieldDef, fieldDefRepo),
          pipelines: createPipelineSyncPort(pipelines, pipelineRepo),
          stages: createStageSyncPort(stages, stageRepo),
          recordTypes: createRecordTypeSyncPort(recordTypes, recordTypeRepo),
        }),
      inject: [
        CRM_AUTH_STRATEGY,
        SalesforceCrmAdapter,
        FieldDefinitionService,
        FieldDefinitionRepository,
        PipelineService,
        PipelineRepository,
        StageService,
        StageRepository,
        RecordTypeService,
        RecordTypeRepository,
      ],
    },
  ],
  exports: [
    CRM_PORT_REGISTRY,
    CRM_SYNC_V2_FLAG,
    SYNC_SUBSCRIPTION_STORE,
    LOOPBACK_FINGERPRINT_STORE,
    CRM_AUTH_STRATEGY,
    SyncCrmEntitiesUseCase,
    WriteCrmFieldUseCase,
    SyncCrmSchemaUseCase,
  ],
})
export class CrmModule {}

function parseFlag(value: string | undefined, defaultValue: boolean): boolean {
  if (value === undefined) return defaultValue;
  return value === 'true' || value === '1';
}
