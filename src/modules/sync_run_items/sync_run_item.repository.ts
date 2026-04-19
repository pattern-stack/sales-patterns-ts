import { Injectable, Inject } from '@nestjs/common';
import { eq, and } from 'drizzle-orm';
import { DRIZZLE } from '@shared/constants/tokens';
import type { DrizzleClient } from '@shared/types/drizzle';
import { BaseRepository } from '@shared/base-classes/base-repository';
import { sync_run_items, type SyncRunItem } from './sync_run_item.entity';

@Injectable()
export class SyncRunItemRepository extends BaseRepository<SyncRunItem> {
  readonly table = sync_run_items;

  constructor(@Inject(DRIZZLE) db: DrizzleClient) {
    super(db);
  }

  // ═══════════════════════════════════════════════════════════════════════
  // Declarative queries (from queries: block in entity YAML)
  // ═══════════════════════════════════════════════════════════════════════

  async findBySyncRunId(syncRunId: string): Promise<SyncRunItem[]> {
    const rows = await this.baseQuery()
      .where(eq(this.table['syncRunId'], syncRunId));
    return rows as SyncRunItem[];
  }

  async findBySyncRunIdAndOperation(syncRunId: string, operation: 'created' | 'updated' | 'deleted' | 'noop' | 'noop_loopback'): Promise<SyncRunItem[]> {
    const rows = await this.baseQuery()
      .where(and(eq(this.table['syncRunId'], syncRunId), eq(this.table['operation'], operation)));
    return rows as SyncRunItem[];
  }

  async findByExternalId(externalId: string): Promise<SyncRunItem[]> {
    const rows = await this.baseQuery()
      .where(eq(this.table['externalId'], externalId));
    return rows as SyncRunItem[];
  }

  async findByEntityTypeAndExternalId(entityType: string, externalId: string): Promise<SyncRunItem[]> {
    const rows = await this.baseQuery()
      .where(and(eq(this.table['entityType'], entityType), eq(this.table['externalId'], externalId)));
    return rows as SyncRunItem[];
  }

  async findByExternalIdAndCreatedAt(externalId: string, createdAt: Date): Promise<SyncRunItem[]> {
    const rows = await this.baseQuery()
      .where(and(eq(this.table['externalId'], externalId), eq(this.table['createdAt'], createdAt)));
    return rows as SyncRunItem[];
  }

  // Inherited from BaseRepository:
  //   findById, findByIds, list, count, exists, create, update, delete, upsertMany
}
