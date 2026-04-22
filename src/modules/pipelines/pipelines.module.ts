/**
 * HAND-EXTENDED GENERATED FILE
 *
 * Codegen generates this module. Hand-added: `PipelineRepository` to the
 * `exports` array so `CrmModule`'s `SyncCrmSchemaUseCase` factory can inject
 * it via normal DI. The schema-sync port (`createPipelineSyncPort`) is a
 * cross-module composition of service + repo that ADR-002's "only service is
 * exported" rule does not anticipate.
 *
 * See: docs/hand-extended-generated-files.md
 */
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
  // Repository is exported so CrmModule's SyncCrmSchemaUseCase can inject it
  // via the createPipelineSyncPort composition. Service still exported per ADR-002.
  exports: [PipelineService, PipelineRepository],
})
export class PipelinesModule {}
