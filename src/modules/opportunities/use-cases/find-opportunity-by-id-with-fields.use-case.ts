import { Injectable } from '@nestjs/common';
import { OpportunityService } from '../opportunity.service';
import type { Opportunity } from '../opportunity.entity';

@Injectable()
export class FindOpportunityByIdWithFieldsUseCase {
  constructor(private readonly service: OpportunityService) {}

  async execute(
    id: string,
  ): Promise<(Opportunity & { fields: Record<string, unknown> }) | null> {
    return this.service.findByIdWithFields(id);
  }
}
