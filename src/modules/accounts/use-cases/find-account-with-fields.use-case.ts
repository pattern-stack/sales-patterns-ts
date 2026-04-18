import { Injectable } from '@nestjs/common';
import { AccountService } from '../account.service';
import type { Account } from '../account.entity';
import { FieldValueService } from '@modules/field_values/field_value.service';
import { FieldDefinitionService } from '@modules/field_definitions/field_definition.service';

export type AccountWithFields = Account & { fields: Record<string, unknown> };

@Injectable()
export class FindAccountWithFieldsUseCase {
  constructor(
    private readonly accounts: AccountService,
    private readonly fieldValues: FieldValueService,
    private readonly fieldDefinitions: FieldDefinitionService,
  ) {}

  async execute(id: string): Promise<AccountWithFields | null> {
    const account = await this.accounts.findById(id);
    if (!account) return null;
    const values = await this.fieldValues.findByEntityIdAndType(id, 'account');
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
    return { ...account, fields };
  }
}
