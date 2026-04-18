import { Injectable } from '@nestjs/common';
import { and, asc, eq, inArray, type SQL } from 'drizzle-orm';
import { OpportunityService } from '../opportunity.service';
import { opportunities, type Opportunity } from '../opportunity.entity';
import { FieldValueService } from '@modules/field_values/field_value.service';
import { field_values } from '@modules/field_values/field_value.entity';
import { FieldDefinitionService } from '@modules/field_definitions/field_definition.service';
import type { Page } from '@shared/http/pagination';
import type { CanonicalState } from './search-opportunities.use-case';

export interface ListOpportunitiesWithFieldsInput {
  userId?: string;
  accountId?: string;
  canonicalState?: CanonicalState;
  isClosed?: boolean;
  isWon?: boolean;
  provider?: string;
  limit: number;
  offset: number;
}

type WithFields = Opportunity & { fields: Record<string, unknown> };

@Injectable()
export class ListOpportunitiesWithFieldsUseCase {
  constructor(
    private readonly opportunitiesService: OpportunityService,
    private readonly fieldValues: FieldValueService,
    private readonly fieldDefinitions: FieldDefinitionService,
  ) {}

  async execute(input: ListOpportunitiesWithFieldsInput): Promise<Page<WithFields>> {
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

    const [rows, total] = await Promise.all([
      this.opportunitiesService.list({ where, limit: input.limit, offset: input.offset, orderBy: asc(opportunities.createdAt) }),
      this.opportunitiesService.count(where),
    ]);

    const ids = rows.map((r) => r.id);
    if (ids.length === 0) return { items: [], total, limit: input.limit, offset: input.offset };

    const values = await this.fieldValues.list({
      where: and(inArray(field_values.entityId, ids), eq(field_values.entityType, 'opportunity')),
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
