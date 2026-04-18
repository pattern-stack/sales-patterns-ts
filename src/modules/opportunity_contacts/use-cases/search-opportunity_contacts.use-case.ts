import { Injectable } from '@nestjs/common';
import { and, asc, eq, type SQL } from 'drizzle-orm';
import { OpportunityContactService } from '../opportunity_contact.service';
import {
  opportunityContacts,
  opportunityContactTypeEnum,
  type OpportunityContact,
} from '../opportunity_contact.entity';
import type { Page } from '@shared/http/pagination';

export type OpportunityContactType = (typeof opportunityContactTypeEnum.enumValues)[number];

export interface SearchOpportunityContactsInput {
  opportunityId?: string;
  contactId?: string;
  type?: OpportunityContactType;
  isCurrent?: boolean;
  limit: number;
  offset: number;
}

@Injectable()
export class SearchOpportunityContactsUseCase {
  constructor(private readonly service: OpportunityContactService) {}

  async execute(input: SearchOpportunityContactsInput): Promise<Page<OpportunityContact>> {
    const conditions: SQL[] = [];
    if (input.opportunityId) conditions.push(eq(opportunityContacts.opportunityId, input.opportunityId));
    if (input.contactId) conditions.push(eq(opportunityContacts.contactId, input.contactId));
    if (input.type) conditions.push(eq(opportunityContacts.type, input.type));
    if (input.isCurrent !== undefined) conditions.push(eq(opportunityContacts.isCurrent, input.isCurrent));

    const where = conditions.length === 0
      ? undefined
      : conditions.length === 1
        ? conditions[0]
        : and(...conditions);

    const [items, total] = await Promise.all([
      this.service.list({ where, limit: input.limit, offset: input.offset, orderBy: asc(opportunityContacts.createdAt) }),
      this.service.count(where),
    ]);

    return { items, total, limit: input.limit, offset: input.offset };
  }
}
