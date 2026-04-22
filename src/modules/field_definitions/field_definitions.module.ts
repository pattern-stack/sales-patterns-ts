/**
 * HAND-EXTENDED GENERATED FILE
 *
 * Codegen generates this module. Hand-added: `FieldDefinitionRepository`
 * to the `exports` array so FieldValuesModule can import this module and
 * resolve the repo via normal DI — the EAV subsystem has a legitimate
 * cross-module read dependency (FieldValueService -> FieldDefinitionRepository)
 * that ADR-002's "only service is exported" rule does not anticipate.
 *
 * OpenAPI port (OPENAPI-2): added OnModuleInit + OPENAPI_REGISTRY injection
 * to register Zod DTOs at module init. Hand-extension (FieldDefinitionRepository
 * in exports) preserved.
 *
 * See: docs/hand-extended-generated-files.md
 */
import { Inject, Module, type OnModuleInit } from '@nestjs/common';
import { OPENAPI_REGISTRY, type OpenApiRegistry } from '@shared/openapi';
import { DatabaseModule } from '@shared/database/database.module';

import { FieldDefinitionRepository } from './field_definition.repository';
import { FieldDefinitionService } from './field_definition.service';
import { FieldDefinitionController } from './field_definition.controller';
// OPENAPI-2: Zod schemas registered with OpenApiRegistry at module init.
import { CreateFieldDefinitionSchema } from './dto/create-field_definition.dto';
import { UpdateFieldDefinitionSchema } from './dto/update-field_definition.dto';
import { FieldDefinitionOutputSchema } from './dto/field_definition-output.dto';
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
export class FieldDefinitionsModule implements OnModuleInit {
  // OPENAPI-2: register this entity's Zod schemas with the shared
  // OpenApiRegistry at module init. OPENAPI-4 awaits `build()` at boot
  // to emit the full /docs-json document.
  constructor(
    @Inject(OPENAPI_REGISTRY) private readonly openApi: OpenApiRegistry,
  ) {}

  onModuleInit(): void {
    this.openApi.registerSchema('CreateFieldDefinitionDto', CreateFieldDefinitionSchema);
    this.openApi.registerSchema('UpdateFieldDefinitionDto', UpdateFieldDefinitionSchema);
    // CLP pipeline names the response schema <Entity>OutputDto (matches
    // classNames.outputDto); the OPENAPI-2 spec sketch uses "ResponseDto"
    // but existing CLP code already publishes OutputDto everywhere, so we
    // keep consistency. OPENAPI-3 decorators reference the same name.
    this.openApi.registerSchema('FieldDefinitionOutputDto', FieldDefinitionOutputSchema);
  }
}
