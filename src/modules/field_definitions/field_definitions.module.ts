import { Module } from '@nestjs/common';
import { DatabaseModule } from '@shared/database/database.module';

import { FieldDefinitionRepository } from './field_definition.repository';
import { FieldDefinitionService } from './field_definition.service';
import { FieldDefinitionController } from './field_definition.controller';
import { FindFieldDefinitionByIdUseCase } from './use-cases/find-field_definition-by-id.use-case';
import { ListFieldDefinitionsUseCase } from './use-cases/list-field_definitions.use-case';
import { declarativeQueryClasses } from './use-cases/declarative-queries';

@Module({
  imports: [
    DatabaseModule,
    // TODO: Add subsystem modules as needed (EventsSubsystemModule, IntegrationsSubsystemModule, etc.)
    // Cross-domain modules from relationships:
  ],
  controllers: [FieldDefinitionController],
  providers: [
    FieldDefinitionRepository,
    FieldDefinitionService,
    FindFieldDefinitionByIdUseCase,
    ListFieldDefinitionsUseCase,
    ...declarativeQueryClasses,
    // TODO: Register hand-written use cases here
  ],
  exports: [FieldDefinitionService],  // Only service is exported (ADR-002)
})
export class FieldDefinitionsModule {}
