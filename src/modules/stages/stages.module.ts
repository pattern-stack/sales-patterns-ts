import { Inject, Module, type OnModuleInit } from '@nestjs/common';
import { OPENAPI_REGISTRY, type OpenApiRegistry } from '@shared/openapi';
import { DatabaseModule } from '@shared/database/database.module';

import { StageRepository } from './stage.repository';
import { StageService } from './stage.service';
import { StageController } from './stage.controller';
// OPENAPI-2: Zod schemas registered with OpenApiRegistry at module init.
import { CreateStageSchema } from './dto/create-stage.dto';
import { UpdateStageSchema } from './dto/update-stage.dto';
import { StageOutputSchema } from './dto/stage-output.dto';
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
export class StagesModule implements OnModuleInit {
  // OPENAPI-2: register this entity's Zod schemas with the shared
  // OpenApiRegistry at module init. OPENAPI-4 awaits `build()` at boot
  // to emit the full /docs-json document.
  constructor(
    @Inject(OPENAPI_REGISTRY) private readonly openApi: OpenApiRegistry,
  ) {}

  onModuleInit(): void {
    this.openApi.registerSchema('CreateStageDto', CreateStageSchema);
    this.openApi.registerSchema('UpdateStageDto', UpdateStageSchema);
    // CLP pipeline names the response schema <Entity>OutputDto (matches
    // classNames.outputDto); the OPENAPI-2 spec sketch uses "ResponseDto"
    // but existing CLP code already publishes OutputDto everywhere, so we
    // keep consistency. OPENAPI-3 decorators reference the same name.
    this.openApi.registerSchema('StageOutputDto', StageOutputSchema);
  }
}
