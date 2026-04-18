/**
 * Declarative Query Use Cases for OpportunityContact
 * Generated from queries: block in relationship YAML — do not edit directly.
 *
 * Each query is an injectable use case class that delegates to the repository.
 * Register all via `declarativeQueryClasses` in the module providers.
 */

import { Injectable } from '@nestjs/common';
import { OpportunityContactRepository } from '../opportunity_contact.repository';
import type { OpportunityContact } from '../opportunity_contact.entity';

@Injectable()
export class FindOpportunityContactByContactIdUseCase {
  constructor(private readonly repository: OpportunityContactRepository) {}

  async execute(contactId: string): Promise<OpportunityContact[]> {
    return this.repository.findByContactId(contactId);
  }
}

@Injectable()
export class FindOpportunityContactByOpportunityIdUseCase {
  constructor(private readonly repository: OpportunityContactRepository) {}

  async execute(opportunityId: string): Promise<OpportunityContact[]> {
    return this.repository.findByOpportunityId(opportunityId);
  }
}

@Injectable()
export class FindOpportunityContactByOpportunityIdAndTypeUseCase {
  constructor(private readonly repository: OpportunityContactRepository) {}

  async execute(opportunityId: string, type: 'champion' | 'blocker' | 'decision_maker' | 'influencer' | 'evaluator' | 'economic_buyer' | 'end_user' | 'coach'): Promise<OpportunityContact[]> {
    return this.repository.findByOpportunityIdAndType(opportunityId, type);
  }
}

@Injectable()
export class FindOpportunityContactByContactIdAndTypeUseCase {
  constructor(private readonly repository: OpportunityContactRepository) {}

  async execute(contactId: string, type: 'champion' | 'blocker' | 'decision_maker' | 'influencer' | 'evaluator' | 'economic_buyer' | 'end_user' | 'coach'): Promise<OpportunityContact[]> {
    return this.repository.findByContactIdAndType(contactId, type);
  }
}

export const declarativeQueryClasses = [
  FindOpportunityContactByContactIdUseCase,
  FindOpportunityContactByOpportunityIdUseCase,
  FindOpportunityContactByOpportunityIdAndTypeUseCase,
  FindOpportunityContactByContactIdAndTypeUseCase,
];
