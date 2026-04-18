import { Injectable, Inject } from '@nestjs/common';
import { eq, and } from 'drizzle-orm';
import { DRIZZLE } from '@shared/constants/tokens';
import type { DrizzleClient } from '@shared/types/drizzle';
import { MetadataEntityRepository } from '@shared/base-classes/metadata-entity-repository';
import type { BehaviorConfig } from '@shared/base-classes/base-repository';
import { field_values, type FieldValue } from './field_value.entity';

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
  // Inherited from MetadataEntityRepository:
  //   findById, findByIds, list, count, exists, create, update, delete, upsertMany
  //   findByEntityIdAndType, listByEntityId, listHistoryByEntityId
}
