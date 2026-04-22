/**
 * HAND-EXTENDED GENERATED FILE
 *
 * Codegen generates this module. Hand-added: import of
 * `FieldDefinitionsModule` so the extended `FieldValueService` (A0.5) can
 * resolve `FieldDefinitionRepository`. The repo is exported by
 * FieldDefinitionsModule.
 *
 * OpenAPI port (OPENAPI-2): added OnModuleInit + OPENAPI_REGISTRY injection
 * to register Zod DTOs at module init. Hand-extension (FieldDefinitionsModule
 * in imports) preserved.
 *
 * See: docs/hand-extended-generated-files.md
 */
import { Inject, Module, type OnModuleInit } from '@nestjs/common';
import { OPENAPI_REGISTRY, type OpenApiRegistry } from '@shared/openapi';
import { DatabaseModule } from '@shared/database/database.module';
import { FieldDefinitionsModule } from '../field_definitions/field_definitions.module';

import { FieldValueRepository } from './field_value.repository';
import { FieldValueService } from './field_value.service';
import { FieldValueController } from './field_value.controller';
// OPENAPI-2: Zod schemas registered with OpenApiRegistry at module init.
import { CreateFieldValueSchema } from './dto/create-field_value.dto';
import { UpdateFieldValueSchema } from './dto/update-field_value.dto';
import { FieldValueOutputSchema } from './dto/field_value-output.dto';
import { FindFieldValueByIdUseCase } from './use-cases/find-field_value-by-id.use-case';
import { ListFieldValuesUseCase } from './use-cases/list-field_values.use-case';
import { declarativeQueryClasses } from './use-cases/declarative-queries';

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
export class FieldValuesModule implements OnModuleInit {
  // OPENAPI-2: register this entity's Zod schemas with the shared
  // OpenApiRegistry at module init. OPENAPI-4 awaits `build()` at boot
  // to emit the full /docs-json document.
  constructor(
    @Inject(OPENAPI_REGISTRY) private readonly openApi: OpenApiRegistry,
  ) {}

  onModuleInit(): void {
    this.openApi.registerSchema('CreateFieldValueDto', CreateFieldValueSchema);
    this.openApi.registerSchema('UpdateFieldValueDto', UpdateFieldValueSchema);
    // CLP pipeline names the response schema <Entity>OutputDto (matches
    // classNames.outputDto); the OPENAPI-2 spec sketch uses "ResponseDto"
    // but existing CLP code already publishes OutputDto everywhere, so we
    // keep consistency. OPENAPI-3 decorators reference the same name.
    this.openApi.registerSchema('FieldValueOutputDto', FieldValueOutputSchema);
  }
}
