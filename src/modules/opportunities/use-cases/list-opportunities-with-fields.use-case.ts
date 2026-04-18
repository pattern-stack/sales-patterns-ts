import { Injectable } from '@nestjs/common';
import { OpportunityService } from '../opportunity.service';
import type { Opportunity } from '../opportunity.entity';

@Injectable()
export class ListOpportunitiesWithFieldsUseCase {
  constructor(private readonly service: OpportunityService) {}

  async execute(): Promise<Array<Opportunity & { fields: Record<string, unknown> }>> {
    return this.service.listWithFields();
  }
}
