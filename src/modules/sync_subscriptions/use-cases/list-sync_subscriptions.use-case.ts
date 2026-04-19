import { Injectable } from '@nestjs/common';
import { SyncSubscriptionService } from '../sync_subscription.service';
import type { SyncSubscription } from '../sync_subscription.entity';

@Injectable()
export class ListSyncSubscriptionsUseCase {
  constructor(private readonly service: SyncSubscriptionService) {}

  async execute(): Promise<SyncSubscription[]> {
    return this.service.list();
  }
}
