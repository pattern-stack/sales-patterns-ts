/**
 * MetadataEntityRepository<TEntity>
 *
 * Family-specific base for metadata entities (field values, field history, tags).
 * Adds entity-scoped lookups, type filtering, history ordering, and bulk upsert.
 *
 * Concrete repos extend this and declare their table + behaviors.
 */
import { eq, and, desc } from 'drizzle-orm';
import type { PgTableWithColumns } from 'drizzle-orm/pg-core';
import { BaseRepository } from './base-repository';
import type { DrizzleTx } from '../types/drizzle';

export abstract class MetadataEntityRepository<TEntity> extends BaseRepository<TEntity> {
  /**
   * Bulk upsert with a caller-specified conflict target.
   * Uses Drizzle's onConflictDoUpdate to merge records.
   * Pass `tx` to run inside a caller-owned Drizzle transaction.
   */
  async upsertMany(
    inputs: Array<Partial<TEntity>>,
    conflictTargetOrTx?: keyof PgTableWithColumns<any>['_']['columns'] | DrizzleTx, // eslint-disable-line @typescript-eslint/no-explicit-any
    tx?: DrizzleTx,
  ): Promise<TEntity[]> {
    // Support both signatures: (inputs, tx?) from the base class contract,
    // and (inputs, conflictTarget, tx?) which callers in this family use.
    const conflictTarget =
      typeof conflictTargetOrTx === 'string' || typeof conflictTargetOrTx === 'symbol'
        ? (conflictTargetOrTx as keyof PgTableWithColumns<any>['_']['columns']) // eslint-disable-line @typescript-eslint/no-explicit-any
        : undefined;
    const runTx = conflictTarget ? tx : (conflictTargetOrTx as DrizzleTx | undefined);

    if (inputs.length === 0) return [];

    if (!conflictTarget) {
      return super.upsertMany(inputs, runTx);
    }

    const data = inputs.map((input) =>
      this.withTimestamps(input as Record<string, unknown>, 'create'),
    );

    const rows = await this.runner(runTx)
      .insert(this.table)
      .values(data as any) // eslint-disable-line @typescript-eslint/no-explicit-any
      .onConflictDoUpdate({
        target: this.table[conflictTarget as string],
        set: data[0] as any, // eslint-disable-line @typescript-eslint/no-explicit-any
      })
      .returning();

    return rows as TEntity[];
  }

  /**
   * Find metadata by entity ID and entity type (compound lookup).
   */
  async findByEntityIdAndType(entityId: string, entityType: string): Promise<TEntity[]> {
    const rows = await this.baseQuery()
      .where(
        and(
          eq(this.table['entityId'], entityId),
          eq(this.table['entityType'], entityType),
        ),
      );
    return rows as TEntity[];
  }

  /**
   * List all metadata records for an entity.
   */
  async listByEntityId(entityId: string): Promise<TEntity[]> {
    const rows = await this.baseQuery()
      .where(eq(this.table['entityId'], entityId));
    return rows as TEntity[];
  }

  /**
   * List metadata history for an entity, ordered by validFrom descending.
   */
  async listHistoryByEntityId(entityId: string): Promise<TEntity[]> {
    const rows = await this.baseQuery()
      .where(eq(this.table['entityId'], entityId))
      .orderBy(desc(this.table['validFrom']));
    return rows as TEntity[];
  }
}
