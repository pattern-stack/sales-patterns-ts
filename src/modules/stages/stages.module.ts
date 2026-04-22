/**
 * HAND-EXTENDED GENERATED FILE
 *
 * Codegen generates this module. Hand-added: `StageRepository` to the
 * `exports` array so `CrmModule`'s `SyncCrmSchemaUseCase` factory can inject
 * it via normal DI. The schema-sync port (`createStageSyncPort`) is a
 * cross-module composition of service + repo that ADR-002's "only service is
 * exported" rule does not anticipate.
 *
 * See: docs/hand-extended-generated-files.md
 */
import { Module } from '@nestjs/common';
import { DatabaseModule } from '@shared/database/database.module';

import { StageRepository } from './stage.repository';
import { StageService } from './stage.service';
import { StageController } from './stage.controller';
import { FindStageByIdUseCase } from './use-cases/find-stage-by-id.use-case';
import { ListStagesUseCase } from './use-cases/list-stages.use-case';
import { CreateStageUseCase } from './use-cases/create-stage.use-case';
import { UpdateStageUseCase } from './use-cases/update-stage.use-case';
import { DeleteStageUseCase } from './use-cases/delete-stage.use-case';

@Module({
  imports: [
    DatabaseModule,
    // TODO: Add subsystem modules as needed (EventsSubsystemModule, IntegrationsSubsystemModule, etc.)
    // Cross-domain modules from relationships:
  ],
  controllers: [StageController],
  providers: [
    StageRepository,
    StageService,
    FindStageByIdUseCase,
    ListStagesUseCase,
    CreateStageUseCase,
    UpdateStageUseCase,
    DeleteStageUseCase,
  ],
  // Repository is exported so CrmModule's SyncCrmSchemaUseCase can inject it
  // via the createStageSyncPort composition. Service still exported per ADR-002.
  exports: [StageService, StageRepository],
})
export class StagesModule {}
