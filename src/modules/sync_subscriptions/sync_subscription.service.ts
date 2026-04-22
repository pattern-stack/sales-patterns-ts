import { Injectable, Inject, Optional } from '@nestjs/common';
import { WithAnalytics } from '@shared/base-classes/with-analytics';
import { EVENT_BUS } from '@shared/constants/tokens';
import { BaseService } from '@shared/base-classes/base-service';
import { SyncSubscriptionRepository } from './sync_subscription.repository';
import type { SyncSubscription } from './sync_subscription.entity';

@Injectable()
export class SyncSubscriptionService extends WithAnalytics(
  BaseService<SyncSubscriptionRepository, SyncSubscription>,
) {
  protected override readonly entityName = 'sync_subscription';

  /** Injected by NestJS when EventsModule is registered. */
  @Optional() @Inject(EVENT_BUS)
  protected override eventBus: any = undefined;

  constructor(
    protected override readonly repository: SyncSubscriptionRepository,
  ) {
    super(repository);
  }

  // Lifecycle events (created/updated/deleted + per-field changes) are emitted
  // automatically by BaseService when the events subsystem is installed.
  //
  // Inherited from BaseService:
  //   findById, findByIds, list, count, exists, create, update, delete


}
