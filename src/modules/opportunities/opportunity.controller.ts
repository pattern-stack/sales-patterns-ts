import { Controller, Get, Param } from '@nestjs/common';
import { FindOpportunityByIdUseCase } from './use-cases/find-opportunity-by-id.use-case';
import { ListOpportunitiesUseCase } from './use-cases/list-opportunities.use-case';
import type { Opportunity } from './opportunity.entity';
// Write use cases must be hand-written. Import them here when ready.

@Controller('opportunities')
export class OpportunityController {
  constructor(
    // All routes go through use cases (ADR-003 — no controller → service shortcuts)
    private readonly findByIdUseCase: FindOpportunityByIdUseCase,
    private readonly listUseCase: ListOpportunitiesUseCase,
    // TODO: inject hand-written write use cases here
  ) {}

  @Get()
  async getAll(): Promise<Opportunity[]> {
    return this.listUseCase.execute();
  }

  @Get(':id')
  async getById(@Param('id') id: string): Promise<Opportunity | null> {
    return this.findByIdUseCase.execute(id);
  }

  // TODO: Add write routes. Each must call a hand-written use case, not the service.
  // Example:
  // @Post()
  // async create(@Body() dto: CreateOpportunityDto): Promise<Opportunity> {
  //   return this.createUseCase.execute(dto);
  // }
}
