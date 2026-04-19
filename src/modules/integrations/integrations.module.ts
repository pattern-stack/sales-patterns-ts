import { Module } from '@nestjs/common';
import { DatabaseModule } from '@shared/database/database.module';

import { IntegrationRepository } from './integration.repository';
import { IntegrationService } from './integration.service';
import { IntegrationController } from './integration.controller';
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
export class IntegrationsModule {}
