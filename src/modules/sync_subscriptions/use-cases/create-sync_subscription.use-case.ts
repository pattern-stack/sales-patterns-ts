import { Injectable } from '@nestjs/common';
import { SyncSubscriptionService } from '../sync_subscription.service';
import type { CreateSyncSubscriptionDto } from '../dto/create-sync_subscription.dto';
import type { SyncSubscription } from '../sync_subscription.entity';

@Injectable()
export class CreateSyncSubscriptionUseCase {
  constructor(private readonly service: SyncSubscriptionService) {}

  async execute(
    dto: CreateSyncSubscriptionDto,
    _opts?: { actor?: { tenantId?: string | null; userId?: string } },
  ): Promise<SyncSubscription> {
    return this.service.create(dto);
  }
}
