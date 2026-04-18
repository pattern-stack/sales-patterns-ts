import { Injectable } from '@nestjs/common';
import { ContactService } from '../contact.service';
import type { Contact } from '../contact.entity';
import { FieldValueService } from '@modules/field_values/field_value.service';
import { FieldDefinitionService } from '@modules/field_definitions/field_definition.service';

export type ContactWithFields = Contact & { fields: Record<string, unknown> };

@Injectable()
export class FindContactWithFieldsUseCase {
  constructor(
    private readonly contacts: ContactService,
    private readonly fieldValues: FieldValueService,
    private readonly fieldDefinitions: FieldDefinitionService,
  ) {}

  async execute(id: string): Promise<ContactWithFields | null> {
    const contact = await this.contacts.findById(id);
    if (!contact) return null;
    const values = await this.fieldValues.findByEntityIdAndType(id, 'contact');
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
    return { ...contact, fields };
  }
}
