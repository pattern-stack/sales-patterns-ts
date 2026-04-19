import { Inject, Injectable } from '@nestjs/common';
import { DRIZZLE, type DrizzleDB } from '@shared/database/database.module';
import { AccountService } from '@modules/accounts/account.service';
import { AccountRepository } from '@modules/accounts/account.repository';
import type { Account } from '@modules/accounts/account.entity';
import type { CanonicalAccount } from '../../models/canonical-account';
import type { ISyncSink } from '../protocols';

const PROVIDER = 'salesforce-crm';

@Injectable()
export class AccountSyncSink implements ISyncSink<CanonicalAccount> {
  constructor(
    private readonly accounts: AccountService,
    private readonly accountRepo: AccountRepository,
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
      return {
        id: saved.id,
        saved: this.localToCanonical(saved, record.parentAccountExternalId),
      };
    });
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
