/**
 * HAND-EXTENDED GENERATED FILE
 *
 * Codegen generates this module. Hand-added: import of
 * `FieldDefinitionsModule` so the extended `FieldValueService` (A0.5) can
 * resolve `FieldDefinitionRepository`. The repo is exported by
 * FieldDefinitionsModule.
 *
 * See: docs/hand-extended-generated-files.md
 */
import { Module } from '@nestjs/common';
import { DatabaseModule } from '@shared/database/database.module';

import { FieldValueRepository } from './field_value.repository';
import { FieldValueService } from './field_value.service';
import { FieldValueController } from './field_value.controller';
import { FindFieldValueByIdUseCase } from './use-cases/find-field_value-by-id.use-case';
import { ListFieldValuesUseCase } from './use-cases/list-field_values.use-case';
import { declarativeQueryClasses } from './use-cases/declarative-queries';
import { FieldDefinitionsModule } from '../field_definitions/field_definitions.module';

@Module({
  imports: [DatabaseModule, FieldDefinitionsModule],
  controllers: [FieldValueController],
  providers: [
    FieldValueRepository,
    FieldValueService,
    FindFieldValueByIdUseCase,
    ListFieldValuesUseCase,
    ...declarativeQueryClasses,
  ],
  exports: [FieldValueService],  // Only service is exported (ADR-002)
})
export class FieldValuesModule {}
