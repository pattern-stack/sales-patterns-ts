import { Injectable, NotFoundException } from '@nestjs/common';
import { OpportunityService } from '../opportunity.service';

@Injectable()
export class DeleteOpportunityUseCase {
  constructor(private readonly service: OpportunityService) {}

  async execute(id: string): Promise<void> {
    const existing = await this.service.findById(id);
    if (!existing) throw new NotFoundException(`Opportunity ${id} not found`);
    await this.service.delete(id);
  }
}
