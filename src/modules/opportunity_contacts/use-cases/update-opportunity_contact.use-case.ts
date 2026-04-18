import { Injectable, NotFoundException } from '@nestjs/common';
import { OpportunityContactService } from '../opportunity_contact.service';
import type { OpportunityContact } from '../opportunity_contact.entity';
import type { UpdateOpportunityContactDto } from '../dto/update-opportunity_contact.dto';

@Injectable()
export class UpdateOpportunityContactUseCase {
  constructor(private readonly service: OpportunityContactService) {}

  async execute(id: string, input: UpdateOpportunityContactDto): Promise<OpportunityContact> {
    const existing = await this.service.findById(id);
    if (!existing) throw new NotFoundException(`OpportunityContact ${id} not found`);
    return this.service.update(id, input as Partial<OpportunityContact>);
  }
}
