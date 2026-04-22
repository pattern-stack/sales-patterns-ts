import { Injectable, Inject } from '@nestjs/common';
import { DRIZZLE } from '@shared/constants/tokens';
import type { DrizzleClient } from '@shared/types/drizzle';
import { FieldValueService } from '../../field_values/field_value.service';
import { OpportunityService } from '../opportunity.service';
import type { CreateOpportunityDto } from '../dto/create-opportunity.dto';
import type { Opportunity } from '../opportunity.entity';

/**
 * EAV compound-write use case (ADR-13).
 *
 * Splits `{ fields, ...core }` from the DTO and persists both halves in a
 * single transaction: core columns go to the opportunity table via
 * OpportunityService, dynamic `fields` go to `field_values` via
 * FieldValueService.upsertFieldsTransactional (which owns the
 * FieldDefinition lookup internally). Atomicity comes from the shared tx;
 * each service still only writes its own domain.
 */
@Injectable()
export class CreateOpportunityUseCase {
  constructor(
    private readonly opportunities: OpportunityService,
    private readonly fields: FieldValueService,
    @Inject(DRIZZLE) private readonly db: DrizzleClient,
  ) {}

  async execute(
    dto: CreateOpportunityDto & { fields?: Record<string, unknown> },
    _opts?: { actor?: { tenantId?: string | null; userId?: string } },
  ): Promise<Opportunity> {
    return this.db.transaction(async (tx) => {
      const { fields, ...core } = dto;
      const entity = await this.opportunities.create(core as CreateOpportunityDto, tx);
      if (fields && Object.keys(fields).length > 0) {
        await this.fields.upsertFieldsTransactional(
          'opportunity',
          entity.id,
          core.userId,
          fields,
          tx,
        );
      }
      return entity;
    });
  }
}
