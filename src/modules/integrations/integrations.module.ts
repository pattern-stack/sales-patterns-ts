/**
 * HAND-EXTENDED GENERATED FILE
 *
 * Codegen generates this module. Hand-added: Connect/Disconnect/Refresh/
 * ListUser IntegrationUseCase quartet in providers + exports for Stack D
 * OAuth use-case surface; broader exports than ADR-002 service-only because
 * CrmModule composes directly. Follow-up: route through service methods.
 *
 * OpenAPI port (OPENAPI-2): added OnModuleInit + OPENAPI_REGISTRY injection
 * to register Zod DTOs at module init. Hand-extensions preserved.
 *
 * See: docs/hand-extended-generated-files.md
 */
import { Inject, Module, type OnModuleInit } from '@nestjs/common';
import { OPENAPI_REGISTRY, type OpenApiRegistry } from '@shared/openapi';
import { DatabaseModule } from '@shared/database/database.module';

import { IntegrationRepository } from './integration.repository';
import { IntegrationService } from './integration.service';
import { IntegrationController } from './integration.controller';
// OPENAPI-2: Zod schemas registered with OpenApiRegistry at module init.
import { CreateIntegrationSchema } from './dto/create-integration.dto';
import { UpdateIntegrationSchema } from './dto/update-integration.dto';
import { IntegrationOutputSchema } from './dto/integration-output.dto';
import { FindIntegrationByIdUseCase } from './use-cases/find-integration-by-id.use-case';
import { ListIntegrationsUseCase } from './use-cases/list-integrations.use-case';
import { CreateIntegrationUseCase } from './use-cases/create-integration.use-case';
import { UpdateIntegrationUseCase } from './use-cases/update-integration.use-case';
import { DeleteIntegrationUseCase } from './use-cases/delete-integration.use-case';
import { ConnectIntegrationUseCase } from './use-cases/connect-integration.use-case';
import { DisconnectIntegrationUseCase } from './use-cases/disconnect-integration.use-case';
import { RefreshIntegrationUseCase } from './use-cases/refresh-integration.use-case';
import { ListUserIntegrationsUseCase } from './use-cases/list-user-integrations.use-case';

@Module({
  imports: [
    DatabaseModule,
    // TODO: Add subsystem modules as needed (EventsSubsystemModule, IntegrationsSubsystemModule, etc.)
    // Cross-domain modules from relationships:
  ],
  controllers: [IntegrationController],
  providers: [
    IntegrationRepository,
    IntegrationService,
    FindIntegrationByIdUseCase,
    ListIntegrationsUseCase,
    CreateIntegrationUseCase,
    UpdateIntegrationUseCase,
    DeleteIntegrationUseCase,
    ConnectIntegrationUseCase,
    DisconnectIntegrationUseCase,
    RefreshIntegrationUseCase,
    ListUserIntegrationsUseCase,
  ],
  exports: [
    IntegrationService,
    IntegrationRepository,
    ConnectIntegrationUseCase,
    DisconnectIntegrationUseCase,
    RefreshIntegrationUseCase,
    ListUserIntegrationsUseCase,
  ],  // Only service is exported (ADR-002)
})
export class IntegrationsModule implements OnModuleInit {
  // OPENAPI-2: register this entity's Zod schemas with the shared
  // OpenApiRegistry at module init. OPENAPI-4 awaits `build()` at boot
  // to emit the full /docs-json document.
  constructor(
    @Inject(OPENAPI_REGISTRY) private readonly openApi: OpenApiRegistry,
  ) {}

  onModuleInit(): void {
    this.openApi.registerSchema('CreateIntegrationDto', CreateIntegrationSchema);
    this.openApi.registerSchema('UpdateIntegrationDto', UpdateIntegrationSchema);
    // CLP pipeline names the response schema <Entity>OutputDto (matches
    // classNames.outputDto); the OPENAPI-2 spec sketch uses "ResponseDto"
    // but existing CLP code already publishes OutputDto everywhere, so we
    // keep consistency. OPENAPI-3 decorators reference the same name.
    this.openApi.registerSchema('IntegrationOutputDto', IntegrationOutputSchema);
  }
}
