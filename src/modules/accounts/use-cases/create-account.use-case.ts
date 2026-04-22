import { Injectable, Inject } from '@nestjs/common';
import { DRIZZLE } from '@shared/constants/tokens';
import type { DrizzleClient } from '@shared/types/drizzle';
import { FieldValueService } from '../../field_values/field_value.service';
import { AccountService } from '../account.service';
import type { CreateAccountDto } from '../dto/create-account.dto';
import type { Account } from '../account.entity';

/**
 * EAV compound-write use case (ADR-13).
 *
 * Splits `{ fields, ...core }` from the DTO and persists both halves in a
 * single transaction: core columns go to the account table via
 * AccountService, dynamic `fields` go to `field_values` via
 * FieldValueService.upsertFieldsTransactional (which owns the
 * FieldDefinition lookup internally). Atomicity comes from the shared tx;
 * each service still only writes its own domain.
 */
@Injectable()
export class CreateAccountUseCase {
  constructor(
    private readonly accounts: AccountService,
    private readonly fields: FieldValueService,
    @Inject(DRIZZLE) private readonly db: DrizzleClient,
  ) {}

  async execute(
    dto: CreateAccountDto & { fields?: Record<string, unknown> },
    _opts?: { actor?: { tenantId?: string | null; userId?: string } },
  ): Promise<Account> {
    return this.db.transaction(async (tx) => {
      const { fields, ...core } = dto;
      const entity = await this.accounts.create(core as CreateAccountDto, tx);
      if (fields && Object.keys(fields).length > 0) {
        await this.fields.upsertFieldsTransactional(
          'account',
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
