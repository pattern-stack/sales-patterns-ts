import { Injectable } from '@nestjs/common';
import { OpportunityContactService } from '../opportunity_contact.service';
import type { OpportunityContact } from '../opportunity_contact.entity';
import type { CreateOpportunityContactDto } from '../dto/create-opportunity_contact.dto';

@Injectable()
export class CreateOpportunityContactUseCase {
  constructor(private readonly service: OpportunityContactService) {}

  execute(input: CreateOpportunityContactDto): Promise<OpportunityContact> {
    return this.service.create(input as Partial<OpportunityContact>);
  }
}
