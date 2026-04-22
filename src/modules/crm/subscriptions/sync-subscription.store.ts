import type { CrmEntityType, CrmSyncCursor } from '@integrations/ports/crm-types';

/**
 * Compound cursor persistence per integration × entity type.
 *
 * Real persistence lands in Stack D (task #22) alongside the integrations
 * entity. The stub keeps B4/B7/B8 unblocked — Map-based in-memory storage,
 * swappable via DI. Same pattern as StubAuthStrategy.
 */
export interface ISyncSubscriptionStore {
  get(
    integrationId: string,
    entityType: CrmEntityType | 'opportunity_contact',
  ): Promise<CrmSyncCursor | null>;
  put(
    integrationId: string,
    entityType: CrmEntityType | 'opportunity_contact',
    cursor: CrmSyncCursor,
  ): Promise<void>;
}

/**
 * In-memory implementation. Dev + test use only — Stack D replaces with a
 * DB-backed store reading from a `sync_subscriptions` row on the integrations
 * aggregate.
 */
// TODO(Stack D / task #22): replace with DB-backed store persisting to sync_subscriptions table
export class StubSyncSubscriptionStore implements ISyncSubscriptionStore {
  private readonly store = new Map<string, CrmSyncCursor>();

  async get(
    integrationId: string,
    entityType: CrmEntityType | 'opportunity_contact',
  ): Promise<CrmSyncCursor | null> {
    return this.store.get(this.key(integrationId, entityType)) ?? null;
  }

  async put(
    integrationId: string,
    entityType: CrmEntityType | 'opportunity_contact',
    cursor: CrmSyncCursor,
  ): Promise<void> {
    this.store.set(this.key(integrationId, entityType), cursor);
  }

  private key(integrationId: string, entityType: string): string {
    return `${integrationId}:${entityType}`;
  }
}
