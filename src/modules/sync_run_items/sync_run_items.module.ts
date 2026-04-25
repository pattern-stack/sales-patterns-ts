/**
 * HAND-EXTENDED GENERATED FILE
 *
 * Codegen generates this module. Hand-added: `SyncRunItemRepository` to the
 * `exports` array so CrmSyncOrchestrator (in src/modules/crm/sync/orchestration/)
 * can `findBySyncRunId` directly to drive per-record event emission. Mirrors
 * the FieldDefinitionsModule pattern — a legitimate cross-module READ
 * dependency that ADR-002's "only service is exported" rule does not
 * anticipate. The orchestrator does not write through the repo; the
 * recorder service still owns write paths.
 *
 * See: docs/hand-extended-generated-files.md
 */
import { Inject, Module, type OnModuleInit } from '@nestjs/common';
import { OPENAPI_REGISTRY, type OpenApiRegistry } from '@shared/openapi';
import { DatabaseModule } from '@shared/database/database.module';

import { SyncRunItemRepository } from './sync_run_item.repository';
import { SyncRunItemService } from './sync_run_item.service';
import { SyncRunItemController } from './sync_run_item.controller';
// OPENAPI-2: Zod schemas registered with OpenApiRegistry at module init.
import { CreateSyncRunItemSchema } from './dto/create-sync_run_item.dto';
import { UpdateSyncRunItemSchema } from './dto/update-sync_run_item.dto';
import { SyncRunItemOutputSchema } from './dto/sync_run_item-output.dto';
import { FindSyncRunItemByIdUseCase } from './use-cases/find-sync_run_item-by-id.use-case';
import { ListSyncRunItemsUseCase } from './use-cases/list-sync_run_items.use-case';
import { CreateSyncRunItemUseCase } from './use-cases/create-sync_run_item.use-case';
import { UpdateSyncRunItemUseCase } from './use-cases/update-sync_run_item.use-case';
import { DeleteSyncRunItemUseCase } from './use-cases/delete-sync_run_item.use-case';
import { declarativeQueryClasses } from './use-cases/declarative-queries';

@Module({
  imports: [
    DatabaseModule,
    // TODO: Add subsystem modules as needed (EventsSubsystemModule, IntegrationsSubsystemModule, etc.)
    // Cross-domain modules from relationships:
  ],
  controllers: [SyncRunItemController],
  providers: [
    SyncRunItemRepository,
    SyncRunItemService,
    FindSyncRunItemByIdUseCase,
    ListSyncRunItemsUseCase,
    CreateSyncRunItemUseCase,
    UpdateSyncRunItemUseCase,
    DeleteSyncRunItemUseCase,
    ...declarativeQueryClasses,
  ],
  // Repository is exported so CrmSyncOrchestrator can read sync_run_items
  // back per run for per-record event emission. Service still exported per
  // ADR-002.
  exports: [SyncRunItemService, SyncRunItemRepository],
})
export class SyncRunItemsModule implements OnModuleInit {
  // OPENAPI-2: register this entity's Zod schemas with the shared
  // OpenApiRegistry at module init. OPENAPI-4 awaits `build()` at boot
  // to emit the full /docs-json document.
  constructor(
    @Inject(OPENAPI_REGISTRY) private readonly openApi: OpenApiRegistry,
  ) {}

  onModuleInit(): void {
    this.openApi.registerSchema('CreateSyncRunItemDto', CreateSyncRunItemSchema);
    this.openApi.registerSchema('UpdateSyncRunItemDto', UpdateSyncRunItemSchema);
    // CLP pipeline names the response schema <Entity>OutputDto (matches
    // classNames.outputDto); the OPENAPI-2 spec sketch uses "ResponseDto"
    // but existing CLP code already publishes OutputDto everywhere, so we
    // keep consistency. OPENAPI-3 decorators reference the same name.
    this.openApi.registerSchema('SyncRunItemOutputDto', SyncRunItemOutputSchema);
  }
}
