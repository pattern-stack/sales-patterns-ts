import { Inject, Injectable } from '@nestjs/common';
import { DRIZZLE, type DrizzleDB } from '@shared/database/database.module';
import { AccountRepository } from '@modules/accounts/account.repository';
import { ContactService } from '@modules/contacts/contact.service';
import { ContactRepository } from '@modules/contacts/contact.repository';
import type { Contact } from '@modules/contacts/contact.entity';
import type { CanonicalContact } from '../../models/canonical-contact';
import type { ISyncSink } from '../protocols';

const PROVIDER = 'salesforce-crm';

@Injectable()
export class ContactSyncSink implements ISyncSink<CanonicalContact> {
  constructor(
    private readonly contacts: ContactService,
    private readonly contactRepo: ContactRepository,
    private readonly accountRepo: AccountRepository,
    @Inject(DRIZZLE) private readonly db: DrizzleDB,
  ) {}

  async findByExternalId(
    userId: string,
    externalId: string,
  ): Promise<CanonicalContact | null> {
    const row = await this.contactRepo.findByUserIdAndExternalId(userId, externalId);
    if (!row) return null;
    return this.localToCanonical(row, await this.accountExternalId(row.accountId));
  }

  async upsertByExternalId(
    userId: string,
    record: CanonicalContact,
  ): Promise<{ id: string; saved: CanonicalContact }> {
    const accountId = record.accountExternalId
      ? (await this.accountRepo.findByUserIdAndExternalId(userId, record.accountExternalId))?.id ??
        null
      : null;

    const write: Partial<Contact> = {
      userId,
      externalId: record.externalId,
      provider: PROVIDER,
      firstName: record.firstName,
      lastName: record.lastName,
      email: record.email,
      accountId,
      providerMetadata: record.providerMetadata,
    };

    return this.db.transaction(async (tx) => {
      const existing = await this.contactRepo.findByUserIdAndExternalId(userId, record.externalId);
      const saved = existing
        ? await this.contacts.update(existing.id, write, tx)
        : await this.contacts.create(write, tx);
      return {
        id: saved.id,
        saved: this.localToCanonical(saved, record.accountExternalId),
      };
    });
  }

  async softDeleteByExternalId(
    userId: string,
    externalId: string,
  ): Promise<{ id: string } | null> {
    const existing = await this.contactRepo.findByUserIdAndExternalId(userId, externalId);
    if (!existing) return null;
    await this.contacts.delete(existing.id);
    return { id: existing.id };
  }

  private localToCanonical(row: Contact, accountExternalId: string | null): CanonicalContact {
    return {
      type: 'contact',
      externalId: row.externalId ?? '',
      lastModifiedAt: row.updatedAt,
      fields: {},
      providerMetadata: (row.providerMetadata as Record<string, unknown>) ?? {},
      firstName: row.firstName,
      lastName: row.lastName,
      email: row.email,
      accountExternalId,
    };
  }

  private async accountExternalId(localId: string | null): Promise<string | null> {
    if (!localId) return null;
    const acct = await this.accountRepo.findById(localId);
    return acct?.externalId ?? null;
  }
}
