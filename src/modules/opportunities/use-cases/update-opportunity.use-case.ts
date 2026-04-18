import { Injectable, NotFoundException } from '@nestjs/common';
import { OpportunityService } from '../opportunity.service';
import type { Opportunity } from '../opportunity.entity';
import type { UpdateOpportunityDto } from '../dto/update-opportunity.dto';

@Injectable()
export class UpdateOpportunityUseCase {
  constructor(private readonly service: OpportunityService) {}

  async execute(id: string, input: UpdateOpportunityDto): Promise<Opportunity> {
    const existing = await this.service.findById(id);
    if (!existing) throw new NotFoundException(`Opportunity ${id} not found`);
    const { amount, closeDate, ...rest } = input;
    const normalized: Partial<Opportunity> = { ...rest };
    if (amount !== undefined) {
      normalized.amount = amount === null ? null : String(amount);
    }
    if (closeDate !== undefined) {
      normalized.closeDate = closeDate === null ? null : closeDate.toISOString().slice(0, 10);
    }
    return this.service.update(id, normalized);
  }
}
