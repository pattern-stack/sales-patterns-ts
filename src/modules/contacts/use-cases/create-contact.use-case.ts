import { Injectable, Inject } from '@nestjs/common';
import { DRIZZLE } from '@shared/constants/tokens';
import type { DrizzleClient } from '@shared/types/drizzle';
import { FieldValueService } from '../../field_values/field_value.service';
import { ContactService } from '../contact.service';
import type { CreateContactDto } from '../dto/create-contact.dto';
import type { Contact } from '../contact.entity';

/**
 * EAV compound-write use case (ADR-13).
 *
 * Splits `{ fields, ...core }` from the DTO and persists both halves in a
 * single transaction: core columns go to the contact table via
 * ContactService, dynamic `fields` go to `field_values` via
 * FieldValueService.upsertFieldsTransactional (which owns the
 * FieldDefinition lookup internally). Atomicity comes from the shared tx;
 * each service still only writes its own domain.
 */
@Injectable()
export class CreateContactUseCase {
  constructor(
    private readonly contacts: ContactService,
    private readonly fields: FieldValueService,
    @Inject(DRIZZLE) private readonly db: DrizzleClient,
  ) {}

  async execute(
    dto: CreateContactDto & { fields?: Record<string, unknown> },
    _opts?: { actor?: { tenantId?: string | null; userId?: string } },
  ): Promise<Contact> {
    return this.db.transaction(async (tx) => {
      const { fields, ...core } = dto;
      const entity = await this.contacts.create(core as CreateContactDto, tx);
      if (fields && Object.keys(fields).length > 0) {
        await this.fields.upsertFieldsTransactional(
          'contact',
          entity.id,
          core.userId,
          fields,
          tx,
        );
      }
      return entity;
    });
  }
}
