/**
 * HAND-EXTENDED GENERATED FILE
 *
 * Codegen generates this module. Hand-added: `RecordTypeRepository` to the
 * `exports` array so `CrmModule`'s `SyncCrmSchemaUseCase` factory can inject
 * it via normal DI. The schema-sync port (`createRecordTypeSyncPort`) is a
 * cross-module composition of service + repo that ADR-002's "only service is
 * exported" rule does not anticipate.
 *
 * See: docs/hand-extended-generated-files.md
 */
import { Module } from '@nestjs/common';
import { DatabaseModule } from '@shared/database/database.module';

import { RecordTypeRepository } from './record_type.repository';
import { RecordTypeService } from './record_type.service';
import { RecordTypeController } from './record_type.controller';
import { FindRecordTypeByIdUseCase } from './use-cases/find-record_type-by-id.use-case';
import { ListRecordTypesUseCase } from './use-cases/list-record_types.use-case';
import { CreateRecordTypeUseCase } from './use-cases/create-record_type.use-case';
import { UpdateRecordTypeUseCase } from './use-cases/update-record_type.use-case';
import { DeleteRecordTypeUseCase } from './use-cases/delete-record_type.use-case';

@Module({
  imports: [
    DatabaseModule,
    // TODO: Add subsystem modules as needed (EventsSubsystemModule, IntegrationsSubsystemModule, etc.)
    // Cross-domain modules from relationships:
  ],
  controllers: [RecordTypeController],
  providers: [
    RecordTypeRepository,
    RecordTypeService,
    FindRecordTypeByIdUseCase,
    ListRecordTypesUseCase,
    CreateRecordTypeUseCase,
    UpdateRecordTypeUseCase,
    DeleteRecordTypeUseCase,
  ],
  // Repository is exported so CrmModule's SyncCrmSchemaUseCase can inject it
  // via the createRecordTypeSyncPort composition. Service still exported per ADR-002.
  exports: [RecordTypeService, RecordTypeRepository],
})
export class RecordTypesModule {}
