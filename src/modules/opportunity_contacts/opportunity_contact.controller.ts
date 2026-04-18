import { Controller, Get, Param } from '@nestjs/common';
import { FindOpportunityContactByIdUseCase } from './use-cases/find-opportunity_contact-by-id.use-case';
import { ListOpportunityContactsUseCase } from './use-cases/list-opportunity_contacts.use-case';
import type { OpportunityContact } from './opportunity_contact.entity';
// Write use cases must be hand-written. Import them here when ready.

@Controller('opportunity_contacts')
export class OpportunityContactController {
  constructor(
    // All routes go through use cases (ADR-003 — no controller → service shortcuts)
    private readonly findByIdUseCase: FindOpportunityContactByIdUseCase,
    private readonly listUseCase: ListOpportunityContactsUseCase,
    // TODO: inject hand-written write use cases here
  ) {}

  @Get()
  async getAll(): Promise<OpportunityContact[]> {
    return this.listUseCase.execute();
  }

  @Get(':id')
  async getById(@Param('id') id: string): Promise<OpportunityContact | null> {
    return this.findByIdUseCase.execute(id);
  }

  // TODO: Add write routes. Each must call a hand-written use case, not the service.
  // Example:
  // @Post()
  // async create(@Body() dto: CreateOpportunityContactDto): Promise<OpportunityContact> {
  //   return this.createUseCase.execute(dto);
  // }
}
