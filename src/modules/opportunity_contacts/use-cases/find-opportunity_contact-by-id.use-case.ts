import { Injectable } from '@nestjs/common';
import { OpportunityContactService } from '../opportunity_contact.service';
import type { OpportunityContact } from '../opportunity_contact.entity';

@Injectable()
export class FindOpportunityContactByIdUseCase {
  constructor(private readonly service: OpportunityContactService) {}

  async execute(id: string): Promise<OpportunityContact | null> {
    return this.service.findById(id);
  }
}
