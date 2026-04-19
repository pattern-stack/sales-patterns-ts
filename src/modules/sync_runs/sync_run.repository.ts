import { Injectable, Inject } from '@nestjs/common';
import { eq, and } from 'drizzle-orm';
import { DRIZZLE } from '@shared/constants/tokens';
import type { DrizzleClient } from '@shared/types/drizzle';
import { BaseRepository } from '@shared/base-classes/base-repository';
import { sync_runs, type SyncRun } from './sync_run.entity';

@Injectable()
export class SyncRunRepository extends BaseRepository<SyncRun> {
  readonly table = sync_runs;

  constructor(@Inject(DRIZZLE) db: DrizzleClient) {
    super(db);
  }

  // ═══════════════════════════════════════════════════════════════════════
  // Declarative queries (from queries: block in entity YAML)
  // ═══════════════════════════════════════════════════════════════════════

  async findByIntegrationId(integrationId: string): Promise<SyncRun[]> {
    const rows = await this.baseQuery()
      .where(eq(this.table['integrationId'], integrationId));
    return rows as SyncRun[];
  }

  async findByIntegrationIdAndDirection(integrationId: string, direction: 'inbound' | 'outbound'): Promise<SyncRun[]> {
    const rows = await this.baseQuery()
      .where(and(eq(this.table['integrationId'], integrationId), eq(this.table['direction'], direction)));
    return rows as SyncRun[];
  }

  async findBySubscriptionId(subscriptionId: string): Promise<SyncRun[]> {
    const rows = await this.baseQuery()
      .where(eq(this.table['subscriptionId'], subscriptionId));
    return rows as SyncRun[];
  }

  async findByStatus(status: 'running' | 'success' | 'failed' | 'no_changes'): Promise<SyncRun[]> {
    const rows = await this.baseQuery()
      .where(eq(this.table['status'], status));
    return rows as SyncRun[];
  }

  async findByStartedAt(startedAt: Date): Promise<SyncRun[]> {
    const rows = await this.baseQuery()
      .where(eq(this.table['startedAt'], startedAt));
    return rows as SyncRun[];
  }

  // Inherited from BaseRepository:
  //   findById, findByIds, list, count, exists, create, update, delete, upsertMany
}
