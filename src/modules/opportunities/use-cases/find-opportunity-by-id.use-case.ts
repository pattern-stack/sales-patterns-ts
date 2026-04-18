import { Injectable } from '@nestjs/common';
import { OpportunityService } from '../opportunity.service';
import type { Opportunity } from '../opportunity.entity';

@Injectable()
export class FindOpportunityByIdUseCase {
  constructor(private readonly service: OpportunityService) {}

  async execute(id: string): Promise<Opportunity | null> {
    return this.service.findById(id);
  }
}
