import { Injectable, Inject } from '@nestjs/common';
import { DRIZZLE } from '@shared/constants/tokens';
import type { DrizzleClient } from '@shared/types/drizzle';
import { FieldValueService } from '../../field_values/field_value.service';
import { ContactService } from '../contact.service';
import type { UpdateContactDto } from '../dto/update-contact.dto';
import type { Contact } from '../contact.entity';

/**
 * EAV compound-write use case (ADR-13).
 *
 * Mirrors CreateUseCase: splits `{ fields, ...core }`, updates core columns
 * via ContactService and upserts dynamic fields via
 * FieldValueService.upsertFieldsTransactional in a single transaction.
 * Returns null if the entity was not found.
 */
@Injectable()
export class UpdateContactUseCase {
  constructor(
    private readonly contacts: ContactService,
    private readonly fields: FieldValueService,
    @Inject(DRIZZLE) private readonly db: DrizzleClient,
  ) {}

  async execute(
    id: string,
    dto: UpdateContactDto & { fields?: Record<string, unknown> },
    _opts?: { actor?: { tenantId?: string | null; userId?: string } },
  ): Promise<Contact | null> {
    return this.db.transaction(async (tx) => {
      const { fields, ...core } = dto;
      const entity = await this.contacts.update(id, core as UpdateContactDto, tx);
      if (!entity) return null;
      if (fields && Object.keys(fields).length > 0) {
        await this.fields.upsertFieldsTransactional(
          'contact',
          entity.id,
          entity.userId,
          fields,
          tx,
        );
      }
      return entity;
    });
  }
}
