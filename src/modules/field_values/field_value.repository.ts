/**
 * HAND-EXTENDED GENERATED FILE
 *
 * Codegen produced the queries + boilerplate. Hand-added: upsertCurrentValues
 * which targets the composite unique index `(entity_type, entity_id,
 * field_definition_id)` so repeated upserts of the same cell update instead
 * of inserting duplicates.
 *
 * See: docs/hand-extended-generated-files.md
 */
import { Injectable, Inject } from '@nestjs/common';
import { and, eq, sql } from 'drizzle-orm';
import { DRIZZLE } from '@shared/constants/tokens';
import type { DrizzleClient, DrizzleTx } from '@shared/types/drizzle';
import { MetadataEntityRepository } from '@shared/base-classes/metadata-entity-repository';
import type { BehaviorConfig } from '@shared/base-classes/base-repository';
import { field_values, type FieldValue, type FieldValueInsert } from './field_value.entity';

@Injectable()
export class FieldValueRepository extends MetadataEntityRepository<FieldValue> {
  readonly table = field_values;

  // Behaviors declared in YAML -> generated as config object
  protected override readonly behaviors: BehaviorConfig = {
    timestamps: true,
    softDelete: false,
    userTracking: false,
  };

  constructor(@Inject(DRIZZLE) db: DrizzleClient) {
    super(db);
  }

  // ═══════════════════════════════════════════════════════════════════════
  // Declarative queries (from queries: block in entity YAML)
  // ═══════════════════════════════════════════════════════════════════════

  async findByEntityIdAndEntityType(entityId: string, entityType: 'opportunity' | 'account' | 'contact'): Promise<FieldValue[]> {
    const rows = await this.baseQuery()
      .where(and(eq(this.table['entityId'], entityId), eq(this.table['entityType'], entityType)));
    return rows as FieldValue[];
  }

  async findByEntityIdAndFieldDefinitionId(entityId: string, fieldDefinitionId: string): Promise<FieldValue | null> {
    const rows = await this.baseQuery()
      .where(and(eq(this.table['entityId'], entityId), eq(this.table['fieldDefinitionId'], fieldDefinitionId)))
      .limit(1);
    return (rows[0] as FieldValue) ?? null;
  }

  async findByUserIdAndEntityType(userId: string, entityType: 'opportunity' | 'account' | 'contact'): Promise<FieldValue[]> {
    const rows = await this.baseQuery()
      .where(and(eq(this.table['userId'], userId), eq(this.table['entityType'], entityType)));
    return rows as FieldValue[];
  }

  // ═══════════════════════════════════════════════════════════════════════
  // Hand-extended: compound upsert for the current-value cell
  // ═══════════════════════════════════════════════════════════════════════

  /**
   * Upsert one row per (entity_type, entity_id, field_definition_id) using
   * the composite unique index. On conflict, updates `value`, `updated_at`,
   * and `user_id` (the caller doing the write). Pass `tx` to run inside a
   * caller-owned Drizzle transaction.
   */
  async upsertCurrentValues(
    rows: FieldValueInsert[],
    tx?: DrizzleTx,
  ): Promise<FieldValue[]> {
    if (rows.length === 0) return [];

    const data = rows.map(
      (row) => this.withTimestamps(row as Record<string, unknown>, 'create') as FieldValueInsert,
    );

    const returned = await this.runner(tx)
      .insert(this.table)
      .values(data)
      .onConflictDoUpdate({
        target: [this.table.entityType, this.table.entityId, this.table.fieldDefinitionId],
        set: {
          value: sql`excluded.value`,
          userId: sql`excluded.user_id`,
          updatedAt: new Date(),
        },
      })
      .returning();

    return returned as FieldValue[];
  }

  // Inherited from MetadataEntityRepository:
  //   findById, findByIds, list, count, exists, create, update, delete, upsertMany
  //   findByEntityIdAndType, listByEntityId, listHistoryByEntityId
}
