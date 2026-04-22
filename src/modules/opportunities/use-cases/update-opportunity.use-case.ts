import { Injectable, Inject } from '@nestjs/common';
import { DRIZZLE } from '@shared/constants/tokens';
import type { DrizzleClient } from '@shared/types/drizzle';
import { FieldValueService } from '../../field_values/field_value.service';
import { OpportunityService } from '../opportunity.service';
import type { UpdateOpportunityDto } from '../dto/update-opportunity.dto';
import type { Opportunity } from '../opportunity.entity';

/**
 * EAV compound-write use case (ADR-13).
 *
 * Mirrors CreateUseCase: splits `{ fields, ...core }`, updates core columns
 * via OpportunityService and upserts dynamic fields via
 * FieldValueService.upsertFieldsTransactional in a single transaction.
 * Returns null if the entity was not found.
 */
@Injectable()
export class UpdateOpportunityUseCase {
  constructor(
    private readonly opportunities: OpportunityService,
    private readonly fields: FieldValueService,
    @Inject(DRIZZLE) private readonly db: DrizzleClient,
  ) {}

  async execute(
    id: string,
    dto: UpdateOpportunityDto & { fields?: Record<string, unknown> },
    _opts?: { actor?: { tenantId?: string | null; userId?: string } },
  ): Promise<Opportunity | null> {
    return this.db.transaction(async (tx) => {
      const { fields, ...core } = dto;
      const entity = await this.opportunities.update(id, core as UpdateOpportunityDto, tx);
      if (!entity) return null;
      if (fields && Object.keys(fields).length > 0) {
        await this.fields.upsertFieldsTransactional(
          'opportunity',
          entity.id,
          entity.userId,
          fields,
          tx,
        );
      }
      return entity;
    });
  }
}
