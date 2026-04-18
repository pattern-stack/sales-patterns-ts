import { Injectable } from '@nestjs/common';
import { OpportunityService } from '../opportunity.service';
import type { Opportunity } from '../opportunity.entity';
import { FieldValueService } from '@modules/field_values/field_value.service';
import { FieldDefinitionService } from '@modules/field_definitions/field_definition.service';

export type OpportunityWithFields = Opportunity & { fields: Record<string, unknown> };

@Injectable()
export class FindOpportunityWithFieldsUseCase {
  constructor(
    private readonly opportunities: OpportunityService,
    private readonly fieldValues: FieldValueService,
    private readonly fieldDefinitions: FieldDefinitionService,
  ) {}

  async execute(id: string): Promise<OpportunityWithFields | null> {
    const opportunity = await this.opportunities.findById(id);
    if (!opportunity) return null;
    const values = await this.fieldValues.findByEntityIdAndType(id, 'opportunity');
    const defIds = Array.from(
      new Set(values.map((v) => v.fieldDefinitionId).filter((x): x is string => Boolean(x))),
    );
    const defs = await this.fieldDefinitions.findByIds(defIds);
    const keyById = new Map(defs.map((d) => [d.id, d.key] as const));
    const fields: Record<string, unknown> = {};
    for (const v of values) {
      if (!v.fieldDefinitionId) continue;
      const key = keyById.get(v.fieldDefinitionId);
      if (key) fields[key] = v.value;
    }
    return { ...opportunity, fields };
  }
}
