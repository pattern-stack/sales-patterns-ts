import { Injectable } from '@nestjs/common';
import { SyncSubscriptionService } from '../sync_subscription.service';
import type { UpdateSyncSubscriptionDto } from '../dto/update-sync_subscription.dto';
import type { SyncSubscription } from '../sync_subscription.entity';

@Injectable()
export class UpdateSyncSubscriptionUseCase {
  constructor(private readonly service: SyncSubscriptionService) {}

  async execute(
    id: string,
    dto: UpdateSyncSubscriptionDto,
    _opts?: { actor?: { tenantId?: string | null; userId?: string } },
  ): Promise<SyncSubscription | null> {
    return this.service.update(id, dto);
  }
}
