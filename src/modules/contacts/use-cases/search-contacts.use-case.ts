import { Injectable } from '@nestjs/common';
import { and, asc, eq, type SQL } from 'drizzle-orm';
import { ContactService } from '../contact.service';
import { contacts, type Contact } from '../contact.entity';
import type { Page } from '@shared/http/pagination';

export interface SearchContactsInput {
  userId?: string;
  accountId?: string;
  email?: string;
  limit: number;
  offset: number;
}

@Injectable()
export class SearchContactsUseCase {
  constructor(private readonly service: ContactService) {}

  async execute(input: SearchContactsInput): Promise<Page<Contact>> {
    const conditions: SQL[] = [];
    if (input.userId) conditions.push(eq(contacts.userId, input.userId));
    if (input.accountId) conditions.push(eq(contacts.accountId, input.accountId));
    if (input.email) conditions.push(eq(contacts.email, input.email));

    const where = conditions.length === 0
      ? undefined
      : conditions.length === 1
        ? conditions[0]
        : and(...conditions);

    const [items, total] = await Promise.all([
      this.service.list({ where, limit: input.limit, offset: input.offset, orderBy: asc(contacts.createdAt) }),
      this.service.count(where),
    ]);

    return { items, total, limit: input.limit, offset: input.offset };
  }
}
