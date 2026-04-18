import { Injectable } from '@nestjs/common';
import { OpportunityService } from '../opportunity.service';
import type { Opportunity } from '../opportunity.entity';
import type { CreateOpportunityDto } from '../dto/create-opportunity.dto';

@Injectable()
export class CreateOpportunityUseCase {
  constructor(private readonly service: OpportunityService) {}

  execute(input: CreateOpportunityDto): Promise<Opportunity> {
    // Drizzle `numeric` round-trips as a string; `date` round-trips as an
    // ISO date string. The generated DTO coerces to number/Date respectively,
    // so we normalize here before handing to the repository.
    const { amount, closeDate, ...rest } = input;
    const normalized: Partial<Opportunity> = {
      ...rest,
      amount: amount === null || amount === undefined ? null : String(amount),
      closeDate: closeDate === null || closeDate === undefined ? null : closeDate.toISOString().slice(0, 10),
    };
    return this.service.create(normalized);
  }
}
