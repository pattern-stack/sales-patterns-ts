import { Injectable } from '@nestjs/common';
import { and, asc, eq, type SQL } from 'drizzle-orm';
import { OpportunityService } from '../opportunity.service';
import { opportunities, type Opportunity } from '../opportunity.entity';
import type { Page } from '@shared/http/pagination';

export type CanonicalState = 'qualifying' | 'developing' | 'proposing' | 'negotiating' | 'closed_won' | 'closed_lost';

export interface SearchOpportunitiesInput {
  userId?: string;
  accountId?: string;
  canonicalState?: CanonicalState;
  isClosed?: boolean;
  isWon?: boolean;
  provider?: string;
  limit: number;
  offset: number;
}

@Injectable()
export class SearchOpportunitiesUseCase {
  constructor(private readonly service: OpportunityService) {}

  async execute(input: SearchOpportunitiesInput): Promise<Page<Opportunity>> {
    const conditions: SQL[] = [];
    if (input.userId) conditions.push(eq(opportunities.userId, input.userId));
    if (input.accountId) conditions.push(eq(opportunities.accountId, input.accountId));
    if (input.canonicalState) conditions.push(eq(opportunities.canonicalState, input.canonicalState));
    if (input.isClosed !== undefined) conditions.push(eq(opportunities.isClosed, input.isClosed));
    if (input.isWon !== undefined) conditions.push(eq(opportunities.isWon, input.isWon));
    if (input.provider) conditions.push(eq(opportunities.provider, input.provider));

    const where = conditions.length === 0
      ? undefined
      : conditions.length === 1
        ? conditions[0]
        : and(...conditions);

    const [items, total] = await Promise.all([
      this.service.list({ where, limit: input.limit, offset: input.offset, orderBy: asc(opportunities.createdAt) }),
      this.service.count(where),
    ]);

    return { items, total, limit: input.limit, offset: input.offset };
  }
}
