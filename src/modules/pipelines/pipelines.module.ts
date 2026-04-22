import { Inject, Module, type OnModuleInit } from '@nestjs/common';
import { OPENAPI_REGISTRY, type OpenApiRegistry } from '@shared/openapi';
import { DatabaseModule } from '@shared/database/database.module';

import { PipelineRepository } from './pipeline.repository';
import { PipelineService } from './pipeline.service';
import { PipelineController } from './pipeline.controller';
// OPENAPI-2: Zod schemas registered with OpenApiRegistry at module init.
import { CreatePipelineSchema } from './dto/create-pipeline.dto';
import { UpdatePipelineSchema } from './dto/update-pipeline.dto';
import { PipelineOutputSchema } from './dto/pipeline-output.dto';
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
export class PipelinesModule implements OnModuleInit {
  // OPENAPI-2: register this entity's Zod schemas with the shared
  // OpenApiRegistry at module init. OPENAPI-4 awaits `build()` at boot
  // to emit the full /docs-json document.
  constructor(
    @Inject(OPENAPI_REGISTRY) private readonly openApi: OpenApiRegistry,
  ) {}

  onModuleInit(): void {
    this.openApi.registerSchema('CreatePipelineDto', CreatePipelineSchema);
    this.openApi.registerSchema('UpdatePipelineDto', UpdatePipelineSchema);
    // CLP pipeline names the response schema <Entity>OutputDto (matches
    // classNames.outputDto); the OPENAPI-2 spec sketch uses "ResponseDto"
    // but existing CLP code already publishes OutputDto everywhere, so we
    // keep consistency. OPENAPI-3 decorators reference the same name.
    this.openApi.registerSchema('PipelineOutputDto', PipelineOutputSchema);
  }
}
