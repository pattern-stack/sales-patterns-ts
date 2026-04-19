import { Injectable, Inject } from '@nestjs/common';
import { eq, and } from 'drizzle-orm';
import { DRIZZLE } from '@shared/constants/tokens';
import type { DrizzleClient } from '@shared/types/drizzle';
import { MetadataEntityRepository } from '@shared/base-classes/metadata-entity-repository';
import type { BehaviorConfig } from '@shared/base-classes/base-repository';
import { field_definitions, type FieldDefinition } from './field_definition.entity';

@Injectable()
export class FieldDefinitionRepository extends MetadataEntityRepository<FieldDefinition> {
  readonly table = field_definitions;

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

  async findByUserIdAndEntityType(userId: string, entityType: 'opportunity' | 'account' | 'contact'): Promise<FieldDefinition[]> {
    const rows = await this.baseQuery()
      .where(and(eq(this.table['userId'], userId), eq(this.table['entityType'], entityType)));
    return rows as FieldDefinition[];
  }

  async findByUserIdAndEntityTypeAndKey(userId: string, entityType: 'opportunity' | 'account' | 'contact', key: string): Promise<FieldDefinition | null> {
    const rows = await this.baseQuery()
      .where(and(eq(this.table['userId'], userId), eq(this.table['entityType'], entityType), eq(this.table['key'], key)))
      .limit(1);
    return (rows[0] as FieldDefinition) ?? null;
  }

  async findByProviderAndEntityType(provider: string, entityType: 'opportunity' | 'account' | 'contact'): Promise<FieldDefinition[]> {
    const rows = await this.baseQuery()
      .where(and(eq(this.table['provider'], provider), eq(this.table['entityType'], entityType)));
    return rows as FieldDefinition[];
  }

  // Inherited from MetadataEntityRepository:
  //   findById, findByIds, list, count, exists, create, update, delete, upsertMany
  //   findByEntityIdAndType, listByEntityId, listHistoryByEntityId
}
