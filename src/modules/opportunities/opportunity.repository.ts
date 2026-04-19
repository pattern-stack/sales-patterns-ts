import { Injectable, Inject } from '@nestjs/common';
import { eq, and } from 'drizzle-orm';
import { DRIZZLE } from '@shared/constants/tokens';
import type { DrizzleClient } from '@shared/types/drizzle';
import { SyncedEntityRepository } from '@shared/base-classes/synced-entity-repository';
import type { BehaviorConfig } from '@shared/base-classes/base-repository';
import { opportunities, type Opportunity } from './opportunity.entity';

@Injectable()
export class OpportunityRepository extends SyncedEntityRepository<Opportunity> {
  readonly table = opportunities;

  // Behaviors declared in YAML -> generated as config object
  protected override readonly behaviors: BehaviorConfig = {
    timestamps: true,
    softDelete: true,
    userTracking: false,
  };

  constructor(@Inject(DRIZZLE) db: DrizzleClient) {
    super(db);
  }

  // ═══════════════════════════════════════════════════════════════════════
  // Declarative queries (from queries: block in entity YAML)
  // ═══════════════════════════════════════════════════════════════════════

  async findByUserId(userId: string): Promise<Opportunity[]> {
    const rows = await this.baseQuery()
      .where(eq(this.table['userId'], userId));
    return rows as Opportunity[];
  }

  async findByUserIdAndAccountId(userId: string, accountId: string): Promise<Opportunity[]> {
    const rows = await this.baseQuery()
      .where(and(eq(this.table['userId'], userId), eq(this.table['accountId'], accountId)));
    return rows as Opportunity[];
  }

  async findByUserIdAndCanonicalState(userId: string, canonicalState: 'qualifying' | 'developing' | 'proposing' | 'negotiating' | 'closed_won' | 'closed_lost'): Promise<Opportunity[]> {
    const rows = await this.baseQuery()
      .where(and(eq(this.table['userId'], userId), eq(this.table['canonicalState'], canonicalState)));
    return rows as Opportunity[];
  }

  async findByUserIdAndExternalId(userId: string, externalId: string): Promise<Opportunity | null> {
    const rows = await this.baseQuery()
      .where(and(eq(this.table['userId'], userId), eq(this.table['externalId'], externalId)))
      .limit(1);
    return (rows[0] as Opportunity) ?? null;
  }

  // Inherited from SyncedEntityRepository:
  //   findById, findByIds, list, count, exists, create, update, delete, upsertMany
  //   findByExternalId, findAllByUserId, findVisibleByUserId, syncUpsert
}
