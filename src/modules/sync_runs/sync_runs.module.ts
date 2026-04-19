import { Module } from '@nestjs/common';
import { DatabaseModule } from '@shared/database/database.module';

import { SyncRunRepository } from './sync_run.repository';
import { SyncRunService } from './sync_run.service';
import { SyncRunController } from './sync_run.controller';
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
export class SyncRunsModule {}
