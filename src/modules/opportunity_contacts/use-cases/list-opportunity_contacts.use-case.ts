import { Injectable } from '@nestjs/common';
import { OpportunityContactService } from '../opportunity_contact.service';
import type { OpportunityContact } from '../opportunity_contact.entity';

@Injectable()
export class ListOpportunityContactsUseCase {
  constructor(private readonly service: OpportunityContactService) {}

  async execute(): Promise<OpportunityContact[]> {
    return this.service.list();
  }
}
