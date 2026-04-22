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
  exports: [RecordTypeService],  // Only service is exported (ADR-002)
})
export class RecordTypesModule {}
