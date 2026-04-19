import { Injectable, NotFoundException } from '@nestjs/common';
import { SyncSubscriptionService } from '../sync_subscription.service';
import type { SyncSubscription } from '../sync_subscription.entity';

@Injectable()
export class FindSyncSubscriptionByIdUseCase {
  constructor(private readonly service: SyncSubscriptionService) {}

  async execute(id: string): Promise<SyncSubscription> {
    const entity = await this.service.findById(id);
    if (entity === null || entity === undefined) {
      throw new NotFoundException(`SyncSubscription not found: ${id}`);
    }
    return entity;
  }
}
