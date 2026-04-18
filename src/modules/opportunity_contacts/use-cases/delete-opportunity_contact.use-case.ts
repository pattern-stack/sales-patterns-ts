import { Injectable, NotFoundException } from '@nestjs/common';
import { OpportunityContactService } from '../opportunity_contact.service';

@Injectable()
export class DeleteOpportunityContactUseCase {
  constructor(private readonly service: OpportunityContactService) {}

  async execute(id: string): Promise<void> {
    const existing = await this.service.findById(id);
    if (!existing) throw new NotFoundException(`OpportunityContact ${id} not found`);
    // Junction has softDelete: false → repository performs a hard delete.
    await this.service.delete(id);
  }
}
