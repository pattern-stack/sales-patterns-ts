import { Module } from '@nestjs/common';
import { DatabaseModule } from '@shared/database/database.module';

import { FieldValueRepository } from './field_value.repository';
import { FieldValueService } from './field_value.service';
import { FieldValueController } from './field_value.controller';
import { FindFieldValueByIdUseCase } from './use-cases/find-field_value-by-id.use-case';
import { ListFieldValuesUseCase } from './use-cases/list-field_values.use-case';
import { declarativeQueryClasses } from './use-cases/declarative-queries';
import { FieldDefinitionRepository } from '../field_definitions/field_definition.repository';

@Module({
  imports: [
    DatabaseModule,
    // TODO: Add subsystem modules as needed (EventsSubsystemModule, IntegrationsSubsystemModule, etc.)
  ],
  controllers: [FieldValueController],
  providers: [
    FieldValueRepository,
    FieldValueService,
    // EAV aggregate: FieldValueService reads FieldDefinitionRepository to
    // resolve key<->id for compound EAV ops. Both tables are metadata-family
    // pieces of the same EAV subsystem (own-aggregate read under ADR-004).
    FieldDefinitionRepository,
    FindFieldValueByIdUseCase,
    ListFieldValuesUseCase,
    ...declarativeQueryClasses,
    // TODO: Register hand-written use cases here
  ],
  exports: [FieldValueService],  // Only service is exported (ADR-002)
})
export class FieldValuesModule {}
