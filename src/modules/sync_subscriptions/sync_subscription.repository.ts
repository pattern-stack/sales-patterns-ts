import { Injectable, Inject } from '@nestjs/common';
import { eq, and } from 'drizzle-orm';
import { DRIZZLE } from '@shared/constants/tokens';
import type { DrizzleClient } from '@shared/types/drizzle';
import { BaseRepository } from '@shared/base-classes/base-repository';
import type { BehaviorConfig } from '@shared/base-classes/base-repository';
import { sync_subscriptions, type SyncSubscription } from './sync_subscription.entity';

@Injectable()
export class SyncSubscriptionRepository extends BaseRepository<SyncSubscription> {
  readonly table = sync_subscriptions;

  // Behaviors declared in YAML -> generated as config object
  protected override readonly behaviors: BehaviorConfig = {
    timestamps: true,
    softDelete: false,
    userTracking: false,
  };

  constructor(@Inject(DRIZZLE) db: DrizzleClient) {
    super(db);
  }

  // ═══════════════════════════════════════════════════════════════════════
  // Declarative queries (from queries: block in entity YAML)
  // ═══════════════════════════════════════════════════════════════════════

  async findByIntegrationId(integrationId: string): Promise<SyncSubscription[]> {
    const rows = await this.baseQuery()
      .where(eq(this.table['integrationId'], integrationId));
    return rows as SyncSubscription[];
  }

  async findByIntegrationIdAndAdapter(integrationId: string, adapter: string): Promise<SyncSubscription[]> {
    const rows = await this.baseQuery()
      .where(and(eq(this.table['integrationId'], integrationId), eq(this.table['adapter'], adapter)));
    return rows as SyncSubscription[];
  }

  async findByIntegrationIdAndAdapterAndDomain(integrationId: string, adapter: string, domain: string): Promise<SyncSubscription[]> {
    const rows = await this.baseQuery()
      .where(and(eq(this.table['integrationId'], integrationId), eq(this.table['adapter'], adapter), eq(this.table['domain'], domain)));
    return rows as SyncSubscription[];
  }

  async findByIntegrationIdAndAdapterAndDomainAndExternalRef(integrationId: string, adapter: string, domain: string, externalRef: string): Promise<SyncSubscription | null> {
    const rows = await this.baseQuery()
      .where(and(eq(this.table['integrationId'], integrationId), eq(this.table['adapter'], adapter), eq(this.table['domain'], domain), eq(this.table['externalRef'], externalRef)))
      .limit(1);
    return (rows[0] as SyncSubscription) ?? null;
  }

  async findByEnabledAndAdapter(enabled: boolean, adapter: string): Promise<SyncSubscription[]> {
    const rows = await this.baseQuery()
      .where(and(eq(this.table['enabled'], enabled), eq(this.table['adapter'], adapter)));
    return rows as SyncSubscription[];
  }

  // Inherited from BaseRepository:
  //   findById, findByIds, list, count, exists, create, update, delete, upsertMany
}
