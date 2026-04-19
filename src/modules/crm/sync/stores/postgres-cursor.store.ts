import { Injectable } from '@nestjs/common';
import { SyncSubscriptionService } from '@modules/sync_subscriptions/sync_subscription.service';
import type { ICursorStore } from '../protocols';

/**
 * ICursorStore backed by `sync_subscriptions.cursor`.
 *
 * Replaces `StubSyncSubscriptionStore`. Cursor shape is opaque at this layer —
 * each strategy owns its shape internally. The column is jsonb.
 */
@Injectable()
export class PostgresCursorStore implements ICursorStore {
  constructor(private readonly subscriptions: SyncSubscriptionService) {}

  async get(subscriptionId: string): Promise<unknown | null> {
    const sub = await this.subscriptions.findById(subscriptionId);
    return sub?.cursor ?? null;
  }

  async put(subscriptionId: string, cursor: unknown): Promise<void> {
    await this.subscriptions.update(subscriptionId, {
      cursor,
      lastSyncAt: new Date(),
    });
  }
}
