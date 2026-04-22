/**
 * HAND-EXTENDED GENERATED FILE
 *
 * Codegen generates this module. Hand-added:
 *  - `RecordTypeRepository` in the `exports` array so `CrmModule`'s
 *    `SyncCrmSchemaUseCase` factory can inject it via normal DI. The
 *    schema-sync port (`createRecordTypeSyncPort`) is a cross-module
 *    composition of service + repo that ADR-002's "only service is
 *    exported" rule does not anticipate.
 *  - OPENAPI-2: `OnModuleInit` + `registerSchema()` for Create/Update/Output DTOs.
 *
 * See: docs/hand-extended-generated-files.md
 */
import { Inject, Module, type OnModuleInit } from '@nestjs/common';
import { OPENAPI_REGISTRY, type OpenApiRegistry } from '@shared/openapi';
import { DatabaseModule } from '@shared/database/database.module';

import { RecordTypeRepository } from './record_type.repository';
import { RecordTypeService } from './record_type.service';
import { RecordTypeController } from './record_type.controller';
// OPENAPI-2: Zod schemas registered with OpenApiRegistry at module init.
import { CreateRecordTypeSchema } from './dto/create-record_type.dto';
import { UpdateRecordTypeSchema } from './dto/update-record_type.dto';
import { RecordTypeOutputSchema } from './dto/record_type-output.dto';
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
export class RecordTypesModule implements OnModuleInit {
  // OPENAPI-2: register this entity's Zod schemas with the shared
  // OpenApiRegistry at module init. OPENAPI-4 awaits `build()` at boot
  // to emit the full /docs-json document.
  constructor(
    @Inject(OPENAPI_REGISTRY) private readonly openApi: OpenApiRegistry,
  ) {}

  onModuleInit(): void {
    this.openApi.registerSchema('CreateRecordTypeDto', CreateRecordTypeSchema);
    this.openApi.registerSchema('UpdateRecordTypeDto', UpdateRecordTypeSchema);
    // CLP pipeline names the response schema <Entity>OutputDto (matches
    // classNames.outputDto); the OPENAPI-2 spec sketch uses "ResponseDto"
    // but existing CLP code already publishes OutputDto everywhere, so we
    // keep consistency. OPENAPI-3 decorators reference the same name.
    this.openApi.registerSchema('RecordTypeOutputDto', RecordTypeOutputSchema);
  }
}
