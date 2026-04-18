import { Injectable } from '@nestjs/common';
import { inArray, type SQL, and, eq, ilike, asc } from 'drizzle-orm';
import { AccountService } from '../account.service';
import { accounts, type Account } from '../account.entity';
import { FieldValueService } from '@modules/field_values/field_value.service';
import { field_values } from '@modules/field_values/field_value.entity';
import { FieldDefinitionService } from '@modules/field_definitions/field_definition.service';
import type { Page } from '@shared/http/pagination';

export interface ListAccountsWithFieldsInput {
  userId?: string;
  provider?: string;
  isVisible?: boolean;
  search?: string;
  limit: number;
  offset: number;
}

type WithFields = Account & { fields: Record<string, unknown> };

@Injectable()
export class ListAccountsWithFieldsUseCase {
  constructor(
    private readonly accountsService: AccountService,
    private readonly fieldValues: FieldValueService,
    private readonly fieldDefinitions: FieldDefinitionService,
  ) {}

  async execute(input: ListAccountsWithFieldsInput): Promise<Page<WithFields>> {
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

    const [rows, total] = await Promise.all([
      this.accountsService.list({ where, limit: input.limit, offset: input.offset, orderBy: asc(accounts.createdAt) }),
      this.accountsService.count(where),
    ]);

    const ids = rows.map((r) => r.id);
    if (ids.length === 0) {
      return { items: [], total, limit: input.limit, offset: input.offset };
    }

    // Load all field values for these accounts in one pass. MetadataEntityService
    // lacks bulk-by-ids, so we compose via list() with a joined where clause.
    const values = await this.fieldValues.list({
      where: and(inArray(field_values.entityId, ids), eq(field_values.entityType, 'account')),
    });

    const defIds = Array.from(
      new Set(values.map((v) => v.fieldDefinitionId).filter((x): x is string => Boolean(x))),
    );
    const defs = await this.fieldDefinitions.findByIds(defIds);
    const keyById = new Map(defs.map((d) => [d.id, d.key] as const));

    const byEntity = new Map<string, Record<string, unknown>>();
    for (const v of values) {
      if (!v.fieldDefinitionId) continue;
      const key = keyById.get(v.fieldDefinitionId);
      if (!key) continue;
      const bag = byEntity.get(v.entityId) ?? {};
      bag[key] = v.value;
      byEntity.set(v.entityId, bag);
    }

    const items: WithFields[] = rows.map((r) => ({ ...r, fields: byEntity.get(r.id) ?? {} }));
    return { items, total, limit: input.limit, offset: input.offset };
  }
}
