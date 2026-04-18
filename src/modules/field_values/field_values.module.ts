import { Module } from '@nestjs/common';
import { DatabaseModule } from '@shared/database/database.module';
// import { FieldDefinitionsModule } from '../field_definitions/field_definitions.module';

import { FieldValueRepository } from './field_value.repository';
import { FieldValueService } from './field_value.service';
import { FieldValueController } from './field_value.controller';
import { FindFieldValueByIdUseCase } from './use-cases/find-field_value-by-id.use-case';
import { ListFieldValuesUseCase } from './use-cases/list-field_values.use-case';
import { declarativeQueryClasses } from './use-cases/declarative-queries';

@Module({
  imports: [
    DatabaseModule,
    // TODO: Add subsystem modules as needed (EventsSubsystemModule, IntegrationsSubsystemModule, etc.)
    // Cross-domain modules from relationships:
    // FieldDefinitionsModule,
  ],
  controllers: [FieldValueController],
  providers: [
    FieldValueRepository,
    FieldValueService,
    FindFieldValueByIdUseCase,
    ListFieldValuesUseCase,
    ...declarativeQueryClasses,
    // TODO: Register hand-written use cases here
  ],
  exports: [FieldValueService],  // Only service is exported (ADR-002)
})
export class FieldValuesModule {}
