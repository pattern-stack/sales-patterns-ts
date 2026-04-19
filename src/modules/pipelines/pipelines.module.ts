import { Module } from '@nestjs/common';
import { DatabaseModule } from '@shared/database/database.module';

import { PipelineRepository } from './pipeline.repository';
import { PipelineService } from './pipeline.service';
import { PipelineController } from './pipeline.controller';
import { FindPipelineByIdUseCase } from './use-cases/find-pipeline-by-id.use-case';
import { ListPipelinesUseCase } from './use-cases/list-pipelines.use-case';
import { CreatePipelineUseCase } from './use-cases/create-pipeline.use-case';
import { UpdatePipelineUseCase } from './use-cases/update-pipeline.use-case';
import { DeletePipelineUseCase } from './use-cases/delete-pipeline.use-case';

@Module({
  imports: [
    DatabaseModule,
    // TODO: Add subsystem modules as needed (EventsSubsystemModule, IntegrationsSubsystemModule, etc.)
    // Cross-domain modules from relationships:
  ],
  controllers: [PipelineController],
  providers: [
    PipelineRepository,
    PipelineService,
    FindPipelineByIdUseCase,
    ListPipelinesUseCase,
    CreatePipelineUseCase,
    UpdatePipelineUseCase,
    DeletePipelineUseCase,
  ],
  exports: [PipelineService],  // Only service is exported (ADR-002)
})
export class PipelinesModule {}
