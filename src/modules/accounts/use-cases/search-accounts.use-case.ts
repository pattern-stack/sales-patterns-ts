import { Injectable } from '@nestjs/common';
import { and, asc, eq, ilike, type SQL } from 'drizzle-orm';
import { AccountService } from '../account.service';
import { accounts, type Account } from '../account.entity';
import type { Page } from '@shared/http/pagination';

export interface SearchAccountsInput {
  userId?: string;
  provider?: string;
  isVisible?: boolean;
  search?: string;
  limit: number;
  offset: number;
}

@Injectable()
export class SearchAccountsUseCase {
  constructor(private readonly service: AccountService) {}

  async execute(input: SearchAccountsInput): Promise<Page<Account>> {
    const conditions: SQL[] = [];
    if (input.userId) conditions.push(eq(accounts.userId, input.userId));
    if (input.provider) conditions.push(eq(accounts.provider, input.provider));
    if (input.isVisible !== undefined) conditions.push(eq(accounts.isVisible, input.isVisible));
    if (input.search) conditions.push(ilike(accounts.name, `%${input.search}%`));

    const where = conditions.length === 0
      ? undefined
      : conditions.length === 1
        ? conditions[0]
        : and(...conditions);

    const [items, total] = await Promise.all([
      this.service.list({
        where,
        limit: input.limit,
        offset: input.offset,
        orderBy: asc(accounts.createdAt),
      }),
      this.service.count(where),
    ]);

    return { items, total, limit: input.limit, offset: input.offset };
  }
}
