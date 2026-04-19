import { Injectable, Inject } from '@nestjs/common';
import { DRIZZLE } from '@shared/constants/tokens';
import type { DrizzleClient } from '@shared/types/drizzle';
import { BaseRepository } from '@shared/base-classes/base-repository';
import type { BehaviorConfig } from '@shared/base-classes/base-repository';
import { and, eq } from 'drizzle-orm';
import { integrations, type Integration } from './integration.entity';

@Injectable()
export class IntegrationRepository extends BaseRepository<Integration> {
  readonly table = integrations;

  // Behaviors declared in YAML -> generated as config object
  protected override readonly behaviors: BehaviorConfig = {
    timestamps: true,
    softDelete: true,
    userTracking: false,
  };

  constructor(@Inject(DRIZZLE) db: DrizzleClient) {
    super(db);
  }

  async findByUserIdAndProvider(
    userId: string,
    provider: 'salesforce-crm' | 'hubspot-crm',
  ): Promise<Integration | null> {
    const rows = await this.baseQuery()
      .where(and(eq(this.table['userId'], userId), eq(this.table['provider'], provider)))
      .limit(1);
    return (rows[0] as Integration) ?? null;
  }

  async findActiveByUser(userId: string): Promise<Integration[]> {
    // baseQuery() already filters deletedAt IS NULL when softDelete is enabled,
    // so this is effectively "all current integrations for a user".
    const rows = await this.baseQuery().where(eq(this.table['userId'], userId));
    return rows as Integration[];
  }

  // Inherited from BaseRepository:
  //   findById, findByIds, list, count, exists, create, update, delete, upsertMany
}
