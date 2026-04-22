import { Injectable } from '@nestjs/common';
import { SyncSubscriptionService } from '../sync_subscription.service';

@Injectable()
export class DeleteSyncSubscriptionUseCase {
  constructor(private readonly service: SyncSubscriptionService) {}

  async execute(
    id: string,
    _opts?: { actor?: { tenantId?: string | null; userId?: string } },
  ): Promise<void> {
    return this.service.delete(id);
  }
}
