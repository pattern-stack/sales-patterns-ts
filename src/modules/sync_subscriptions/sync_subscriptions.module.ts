import { Module } from '@nestjs/common';
import { DatabaseModule } from '@shared/database/database.module';

import { SyncSubscriptionRepository } from './sync_subscription.repository';
import { SyncSubscriptionService } from './sync_subscription.service';
import { SyncSubscriptionController } from './sync_subscription.controller';
import { FindSyncSubscriptionByIdUseCase } from './use-cases/find-sync_subscription-by-id.use-case';
import { ListSyncSubscriptionsUseCase } from './use-cases/list-sync_subscriptions.use-case';
import { CreateSyncSubscriptionUseCase } from './use-cases/create-sync_subscription.use-case';
import { UpdateSyncSubscriptionUseCase } from './use-cases/update-sync_subscription.use-case';
import { DeleteSyncSubscriptionUseCase } from './use-cases/delete-sync_subscription.use-case';
import { declarativeQueryClasses } from './use-cases/declarative-queries';

@Module({
  imports: [
    DatabaseModule,
    // TODO: Add subsystem modules as needed (EventsSubsystemModule, IntegrationsSubsystemModule, etc.)
    // Cross-domain modules from relationships:
  ],
  controllers: [SyncSubscriptionController],
  providers: [
    SyncSubscriptionRepository,
    SyncSubscriptionService,
    FindSyncSubscriptionByIdUseCase,
    ListSyncSubscriptionsUseCase,
    CreateSyncSubscriptionUseCase,
    UpdateSyncSubscriptionUseCase,
    DeleteSyncSubscriptionUseCase,
    ...declarativeQueryClasses,
  ],
  exports: [SyncSubscriptionService],  // Only service is exported (ADR-002)
})
export class SyncSubscriptionsModule {}
