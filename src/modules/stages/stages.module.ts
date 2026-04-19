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
  exports: [StageService],  // Only service is exported (ADR-002)
})
export class StagesModule {}
