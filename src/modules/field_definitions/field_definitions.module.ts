/**
 * HAND-EXTENDED GENERATED FILE
 *
 * Codegen generates this module. Hand-added: `FieldDefinitionRepository`
 * to the `exports` array so FieldValuesModule can import this module and
 * resolve the repo via normal DI — the EAV subsystem has a legitimate
 * cross-module read dependency (FieldValueService -> FieldDefinitionRepository)
 * that ADR-002's "only service is exported" rule does not anticipate.
 *
 * See: docs/hand-extended-generated-files.md
 */
import { Module } from '@nestjs/common';
import { DatabaseModule } from '@shared/database/database.module';

import { FieldDefinitionRepository } from './field_definition.repository';
import { FieldDefinitionService } from './field_definition.service';
import { FieldDefinitionController } from './field_definition.controller';
import { FindFieldDefinitionByIdUseCase } from './use-cases/find-field_definition-by-id.use-case';
import { ListFieldDefinitionsUseCase } from './use-cases/list-field_definitions.use-case';
import { declarativeQueryClasses } from './use-cases/declarative-queries';

@Module({
  imports: [DatabaseModule],
  controllers: [FieldDefinitionController],
  providers: [
    FieldDefinitionRepository,
    FieldDefinitionService,
    FindFieldDefinitionByIdUseCase,
    ListFieldDefinitionsUseCase,
    ...declarativeQueryClasses,
  ],
  // Repository is exported so FieldValuesModule can inject it into the
  // extended FieldValueService (A0.5). Service still exported per ADR-002.
  exports: [FieldDefinitionService, FieldDefinitionRepository],
})
export class FieldDefinitionsModule {}
