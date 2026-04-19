import { Module } from '@nestjs/common';
import { DatabaseModule } from '@shared/database/database.module';

import { SyncRunItemRepository } from './sync_run_item.repository';
import { SyncRunItemService } from './sync_run_item.service';
import { SyncRunItemController } from './sync_run_item.controller';
import { FindSyncRunItemByIdUseCase } from './use-cases/find-sync_run_item-by-id.use-case';
import { ListSyncRunItemsUseCase } from './use-cases/list-sync_run_items.use-case';
import { CreateSyncRunItemUseCase } from './use-cases/create-sync_run_item.use-case';
import { UpdateSyncRunItemUseCase } from './use-cases/update-sync_run_item.use-case';
import { DeleteSyncRunItemUseCase } from './use-cases/delete-sync_run_item.use-case';
import { declarativeQueryClasses } from './use-cases/declarative-queries';

@Module({
  imports: [
    DatabaseModule,
    // TODO: Add subsystem modules as needed (EventsSubsystemModule, IntegrationsSubsystemModule, etc.)
    // Cross-domain modules from relationships:
  ],
  controllers: [SyncRunItemController],
  providers: [
    SyncRunItemRepository,
    SyncRunItemService,
    FindSyncRunItemByIdUseCase,
    ListSyncRunItemsUseCase,
    CreateSyncRunItemUseCase,
    UpdateSyncRunItemUseCase,
    DeleteSyncRunItemUseCase,
    ...declarativeQueryClasses,
  ],
  exports: [SyncRunItemService],  // Only service is exported (ADR-002)
})
export class SyncRunItemsModule {}
