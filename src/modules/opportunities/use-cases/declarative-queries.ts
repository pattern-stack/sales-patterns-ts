/**
 * Declarative Query Use Cases for Opportunity
 * Generated from queries: block in entity YAML — do not edit directly.
 *
 * Each query is an injectable use case class that delegates to the repository.
 * Register all via `declarativeQueryClasses` in the module providers.
 */

import { Injectable } from '@nestjs/common';
import { OpportunityRepository } from '../opportunity.repository';
import type { Opportunity } from '../opportunity.entity';

@Injectable()
export class FindOpportunityByUserIdUseCase {
  constructor(private readonly repository: OpportunityRepository) {}

  async execute(userId: string): Promise<Opportunity[]> {
    return this.repository.findByUserId(userId);
  }
}

@Injectable()
export class FindOpportunityByUserIdAndAccountIdUseCase {
  constructor(private readonly repository: OpportunityRepository) {}

  async execute(userId: string, accountId: string): Promise<Opportunity[]> {
    return this.repository.findByUserIdAndAccountId(userId, accountId);
  }
}

@Injectable()
export class FindOpportunityByUserIdAndCanonicalStateUseCase {
  constructor(private readonly repository: OpportunityRepository) {}

  async execute(userId: string, canonicalState: 'qualifying' | 'developing' | 'proposing' | 'negotiating' | 'closed_won' | 'closed_lost'): Promise<Opportunity[]> {
    return this.repository.findByUserIdAndCanonicalState(userId, canonicalState);
  }
}

@Injectable()
export class FindOpportunityByUserIdAndExternalIdUseCase {
  constructor(private readonly repository: OpportunityRepository) {}

  async execute(userId: string, externalId: string): Promise<Opportunity | null> {
    return this.repository.findByUserIdAndExternalId(userId, externalId);
  }
}

export const declarativeQueryClasses = [
  FindOpportunityByUserIdUseCase,
  FindOpportunityByUserIdAndAccountIdUseCase,
  FindOpportunityByUserIdAndCanonicalStateUseCase,
  FindOpportunityByUserIdAndExternalIdUseCase,
];
