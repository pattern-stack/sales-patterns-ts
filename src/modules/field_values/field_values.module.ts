/**
 * HAND-EXTENDED GENERATED FILE
 *
 * Codegen generates this module. Hand-added: `FieldDefinitionRepository`
 * as a provider so the extended `FieldValueService` (A0.5) can resolve
 * field keys to ids without hopping across modules. field_definitions +
 * field_values are one EAV aggregate (metadata family).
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
import { FieldDefinitionRepository } from '../field_definitions/field_definition.repository';

@Module({
  imports: [DatabaseModule],
  controllers: [FieldValueController],
  providers: [
    FieldValueRepository,
    FieldValueService,
    // EAV aggregate: FieldValueService reads FieldDefinitionRepository to
    // resolve key<->id for compound ops (A0.5). Own-aggregate read under
    // ADR-004 — both tables are metadata-family pieces of the same EAV
    // subsystem.
    FieldDefinitionRepository,
    FindFieldValueByIdUseCase,
    ListFieldValuesUseCase,
    ...declarativeQueryClasses,
  ],
  exports: [FieldValueService],  // Only service is exported (ADR-002)
})
export class FieldValuesModule {}
