import { Inject, Module, type OnModuleInit } from '@nestjs/common';
import { OPENAPI_REGISTRY, type OpenApiRegistry } from '@shared/openapi';
import { DatabaseModule } from '@shared/database/database.module';

import { SyncRunRepository } from './sync_run.repository';
import { SyncRunService } from './sync_run.service';
import { SyncRunController } from './sync_run.controller';
// OPENAPI-2: Zod schemas registered with OpenApiRegistry at module init.
import { CreateSyncRunSchema } from './dto/create-sync_run.dto';
import { UpdateSyncRunSchema } from './dto/update-sync_run.dto';
import { SyncRunOutputSchema } from './dto/sync_run-output.dto';
import { FindSyncRunByIdUseCase } from './use-cases/find-sync_run-by-id.use-case';
import { ListSyncRunsUseCase } from './use-cases/list-sync_runs.use-case';
import { CreateSyncRunUseCase } from './use-cases/create-sync_run.use-case';
import { UpdateSyncRunUseCase } from './use-cases/update-sync_run.use-case';
import { DeleteSyncRunUseCase } from './use-cases/delete-sync_run.use-case';
import { declarativeQueryClasses } from './use-cases/declarative-queries';

@Module({
  imports: [
    DatabaseModule,
    // TODO: Add subsystem modules as needed (EventsSubsystemModule, IntegrationsSubsystemModule, etc.)
    // Cross-domain modules from relationships:
  ],
  controllers: [SyncRunController],
  providers: [
    SyncRunRepository,
    SyncRunService,
    FindSyncRunByIdUseCase,
    ListSyncRunsUseCase,
    CreateSyncRunUseCase,
    UpdateSyncRunUseCase,
    DeleteSyncRunUseCase,
    ...declarativeQueryClasses,
  ],
  exports: [SyncRunService],  // Only service is exported (ADR-002)
})
export class SyncRunsModule implements OnModuleInit {
  // OPENAPI-2: register this entity's Zod schemas with the shared
  // OpenApiRegistry at module init. OPENAPI-4 awaits `build()` at boot
  // to emit the full /docs-json document.
  constructor(
    @Inject(OPENAPI_REGISTRY) private readonly openApi: OpenApiRegistry,
  ) {}

  onModuleInit(): void {
    this.openApi.registerSchema('CreateSyncRunDto', CreateSyncRunSchema);
    this.openApi.registerSchema('UpdateSyncRunDto', UpdateSyncRunSchema);
    // CLP pipeline names the response schema <Entity>OutputDto (matches
    // classNames.outputDto); the OPENAPI-2 spec sketch uses "ResponseDto"
    // but existing CLP code already publishes OutputDto everywhere, so we
    // keep consistency. OPENAPI-3 decorators reference the same name.
    this.openApi.registerSchema('SyncRunOutputDto', SyncRunOutputSchema);
  }
}
