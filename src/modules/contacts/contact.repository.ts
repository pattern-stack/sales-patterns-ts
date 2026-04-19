import { Injectable, Inject } from '@nestjs/common';
import { eq, and } from 'drizzle-orm';
import { DRIZZLE } from '@shared/constants/tokens';
import type { DrizzleClient } from '@shared/types/drizzle';
import { SyncedEntityRepository } from '@shared/base-classes/synced-entity-repository';
import type { BehaviorConfig } from '@shared/base-classes/base-repository';
import { contacts, type Contact } from './contact.entity';

@Injectable()
export class ContactRepository extends SyncedEntityRepository<Contact> {
  readonly table = contacts;

  // Behaviors declared in YAML -> generated as config object
  protected override readonly behaviors: BehaviorConfig = {
    timestamps: true,
    softDelete: true,
    userTracking: false,
  };

  constructor(@Inject(DRIZZLE) db: DrizzleClient) {
    super(db);
  }

  // ═══════════════════════════════════════════════════════════════════════
  // Declarative queries (from queries: block in entity YAML)
  // ═══════════════════════════════════════════════════════════════════════

  async findByUserId(userId: string): Promise<Contact[]> {
    const rows = await this.baseQuery()
      .where(eq(this.table['userId'], userId));
    return rows as Contact[];
  }

  async findByUserIdAndAccountId(userId: string, accountId: string): Promise<Contact[]> {
    const rows = await this.baseQuery()
      .where(and(eq(this.table['userId'], userId), eq(this.table['accountId'], accountId)));
    return rows as Contact[];
  }

  async findByUserIdAndEmail(userId: string, email: string): Promise<Contact[]> {
    const rows = await this.baseQuery()
      .where(and(eq(this.table['userId'], userId), eq(this.table['email'], email)));
    return rows as Contact[];
  }

  async findByUserIdAndExternalId(userId: string, externalId: string): Promise<Contact | null> {
    const rows = await this.baseQuery()
      .where(and(eq(this.table['userId'], userId), eq(this.table['externalId'], externalId)))
      .limit(1);
    return (rows[0] as Contact) ?? null;
  }

  // Inherited from SyncedEntityRepository:
  //   findById, findByIds, list, count, exists, create, update, delete, upsertMany
  //   findByExternalId, findAllByUserId, findVisibleByUserId, syncUpsert
}
