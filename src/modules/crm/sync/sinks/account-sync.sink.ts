import { Inject, Injectable } from '@nestjs/common';
import { DRIZZLE, type DrizzleDB } from '@shared/database/database.module';
import { AccountService } from '@modules/accounts/account.service';
import { AccountRepository } from '@modules/accounts/account.repository';
import { FieldValueService } from '@modules/field_values/field_value.service';
import { FieldDefinitionRepository } from '@modules/field_definitions/field_definition.repository';
import type { Account } from '@modules/accounts/account.entity';
import type { DrizzleTx } from '@shared/types/drizzle';
import type { CanonicalAccount } from '../../models/canonical-account';
import type { ISyncSink } from '../protocols';

const PROVIDER = 'salesforce-crm';

@Injectable()
export class AccountSyncSink implements ISyncSink<CanonicalAccount> {
  constructor(
    private readonly accounts: AccountService,
    private readonly accountRepo: AccountRepository,
    private readonly fieldValues: FieldValueService,
    private readonly fieldDefRepo: FieldDefinitionRepository,
    @Inject(DRIZZLE) private readonly db: DrizzleDB,
  ) {}

  async findByExternalId(
    userId: string,
    externalId: string,
  ): Promise<CanonicalAccount | null> {
    const row = await this.accountRepo.findByUserIdAndExternalId(userId, externalId);
    if (!row) return null;
    return this.localToCanonical(row, await this.parentExternalId(row.parentAccountId));
  }

  async upsertByExternalId(
    userId: string,
    record: CanonicalAccount,
  ): Promise<{ id: string; saved: CanonicalAccount }> {
    const parentAccountId = record.parentAccountExternalId
      ? (await this.accountRepo.findByUserIdAndExternalId(userId, record.parentAccountExternalId))
          ?.id ?? null
      : null;

    const write: Partial<Account> = {
      userId,
      externalId: record.externalId,
      provider: PROVIDER,
      name: record.name,
      website: record.website,
      parentAccountId,
      providerMetadata: record.providerMetadata,
    };

    return this.db.transaction(async (tx) => {
      const existing = await this.accountRepo.findByUserIdAndExternalId(userId, record.externalId);
      const saved = existing
        ? await this.accounts.update(existing.id, write, tx)
        : await this.accounts.create(write, tx);

      const filtered = await this.filterKnownFields(userId, 'account', record.fields);
      if (Object.keys(filtered).length > 0) {
        await this.fieldValues.upsertFieldsTransactional(
          'account',
          saved.id,
          userId,
          filtered,
          tx as DrizzleTx,
        );
      }

      return {
        id: saved.id,
        saved: this.localToCanonical(saved, record.parentAccountExternalId),
      };
    });
  }

  private async filterKnownFields(
    userId: string,
    entityType: 'opportunity' | 'account' | 'contact',
    fields: Record<string, unknown> | undefined,
  ): Promise<Record<string, unknown>> {
    if (!fields || Object.keys(fields).length === 0) return {};
    const defs = await this.fieldDefRepo.findByUserIdAndEntityType(userId, entityType);
    const known = new Set(defs.map((d) => d.key));
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(fields)) {
      if (known.has(k)) out[k] = v;
    }
    return out;
  }

  async softDeleteByExternalId(
    userId: string,
    externalId: string,
  ): Promise<{ id: string } | null> {
    const existing = await this.accountRepo.findByUserIdAndExternalId(userId, externalId);
    if (!existing) return null;
    await this.accounts.delete(existing.id);
    return { id: existing.id };
  }

  private localToCanonical(
    row: Account,
    parentAccountExternalId: string | null,
  ): CanonicalAccount {
    return {
      type: 'account',
      externalId: row.externalId ?? '',
      lastModifiedAt: row.updatedAt,
      fields: {},
      providerMetadata: (row.providerMetadata as Record<string, unknown>) ?? {},
      name: row.name,
      website: row.website,
      parentAccountExternalId,
    };
  }

  private async parentExternalId(localId: string | null): Promise<string | null> {
    if (!localId) return null;
    const acct = await this.accountRepo.findById(localId);
    return acct?.externalId ?? null;
  }
}
