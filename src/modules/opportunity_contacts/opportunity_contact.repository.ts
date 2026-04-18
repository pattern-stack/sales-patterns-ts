import { Injectable, Inject } from '@nestjs/common';
import { eq, and } from 'drizzle-orm';
import { DRIZZLE } from '@shared/constants/tokens';
import type { DrizzleClient } from '@shared/types/drizzle';
import { BaseRepository } from '@shared/base-classes/base-repository';
import { opportunityContacts, type OpportunityContact } from './opportunity_contact.entity';

@Injectable()
export class OpportunityContactRepository extends BaseRepository<OpportunityContact> {
  readonly table = opportunityContacts;

  // Behaviors: timestamps always enabled for relationships
  protected override readonly behaviors = {
    timestamps: true,
    softDelete: false,
    userTracking: false,
  };

  constructor(@Inject(DRIZZLE) db: DrizzleClient) {
    super(db);
  }

  // ═══════════════════════════════════════════════════════════════════════
  // Declarative queries (from queries: block in relationship YAML)
  // ═══════════════════════════════════════════════════════════════════════

  async findByContactId(contactId: string): Promise<OpportunityContact[]> {
    const rows = await this.baseQuery()
      .where(eq(this.table['contactId'], contactId));
    return rows as OpportunityContact[];
  }

  async findByOpportunityId(opportunityId: string): Promise<OpportunityContact[]> {
    const rows = await this.baseQuery()
      .where(eq(this.table['opportunityId'], opportunityId));
    return rows as OpportunityContact[];
  }

  async findByOpportunityIdAndType(opportunityId: string, type: 'champion' | 'blocker' | 'decision_maker' | 'influencer' | 'evaluator' | 'economic_buyer' | 'end_user' | 'coach'): Promise<OpportunityContact[]> {
    const rows = await this.baseQuery()
      .where(and(eq(this.table['opportunityId'], opportunityId), eq(this.table['type'], type)));
    return rows as OpportunityContact[];
  }

  async findByContactIdAndType(contactId: string, type: 'champion' | 'blocker' | 'decision_maker' | 'influencer' | 'evaluator' | 'economic_buyer' | 'end_user' | 'coach'): Promise<OpportunityContact[]> {
    const rows = await this.baseQuery()
      .where(and(eq(this.table['contactId'], contactId), eq(this.table['type'], type)));
    return rows as OpportunityContact[];
  }
  // Inherited from BaseRepository:
  //   findById, findByIds, list, count, exists, create, update, delete, upsertMany
}
