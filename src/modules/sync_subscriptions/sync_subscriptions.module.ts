import { Inject, Module, type OnModuleInit } from '@nestjs/common';
import { OPENAPI_REGISTRY, type OpenApiRegistry } from '@shared/openapi';
import { DatabaseModule } from '@shared/database/database.module';

import { SyncSubscriptionRepository } from './sync_subscription.repository';
import { SyncSubscriptionService } from './sync_subscription.service';
import { SyncSubscriptionController } from './sync_subscription.controller';
// OPENAPI-2: Zod schemas registered with OpenApiRegistry at module init.
import { CreateSyncSubscriptionSchema } from './dto/create-sync_subscription.dto';
import { UpdateSyncSubscriptionSchema } from './dto/update-sync_subscription.dto';
import { SyncSubscriptionOutputSchema } from './dto/sync_subscription-output.dto';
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
export class SyncSubscriptionsModule implements OnModuleInit {
  // OPENAPI-2: register this entity's Zod schemas with the shared
  // OpenApiRegistry at module init. OPENAPI-4 awaits `build()` at boot
  // to emit the full /docs-json document.
  constructor(
    @Inject(OPENAPI_REGISTRY) private readonly openApi: OpenApiRegistry,
  ) {}

  onModuleInit(): void {
    this.openApi.registerSchema('CreateSyncSubscriptionDto', CreateSyncSubscriptionSchema);
    this.openApi.registerSchema('UpdateSyncSubscriptionDto', UpdateSyncSubscriptionSchema);
    // CLP pipeline names the response schema <Entity>OutputDto (matches
    // classNames.outputDto); the OPENAPI-2 spec sketch uses "ResponseDto"
    // but existing CLP code already publishes OutputDto everywhere, so we
    // keep consistency. OPENAPI-3 decorators reference the same name.
    this.openApi.registerSchema('SyncSubscriptionOutputDto', SyncSubscriptionOutputSchema);
  }
}
