import { Controller, Get, Post, Patch, Delete, Body, Param } from '@nestjs/common';
import { FindOpportunityByIdUseCase } from './use-cases/find-opportunity-by-id.use-case';
import { ListOpportunitiesUseCase } from './use-cases/list-opportunities.use-case';
import { FindOpportunityByIdWithFieldsUseCase } from './use-cases/find-opportunity-by-id-with-fields.use-case';
import { ListOpportunitiesWithFieldsUseCase } from './use-cases/list-opportunities-with-fields.use-case';
import { CreateOpportunityUseCase } from './use-cases/create-opportunity.use-case';
import { UpdateOpportunityUseCase } from './use-cases/update-opportunity.use-case';
import { DeleteOpportunityUseCase } from './use-cases/delete-opportunity.use-case';
import type { CreateOpportunityDto } from './dto/create-opportunity.dto';
import type { UpdateOpportunityDto } from './dto/update-opportunity.dto';
import type { Opportunity } from './opportunity.entity';

@Controller('opportunities')
export class OpportunityController {
  constructor(
    // All routes go through use cases (ADR-003 — no controller → service shortcuts)
    private readonly findByIdUseCase: FindOpportunityByIdUseCase,
    private readonly listUseCase: ListOpportunitiesUseCase,
    private readonly findByIdWithFieldsUseCase: FindOpportunityByIdWithFieldsUseCase,
    private readonly listWithFieldsUseCase: ListOpportunitiesWithFieldsUseCase,
    private readonly createUseCase: CreateOpportunityUseCase,
    private readonly updateUseCase: UpdateOpportunityUseCase,
    private readonly deleteUseCase: DeleteOpportunityUseCase,
  ) {}

  @Get()
  async getAll(): Promise<Opportunity[]> {
    return this.listUseCase.execute();
  }

  @Get('with-fields')
  async getAllWithFields(): Promise<Array<Opportunity & { fields: Record<string, unknown> }>> {
    return this.listWithFieldsUseCase.execute();
  }

  @Get(':id')
  async getById(@Param('id') id: string): Promise<Opportunity | null> {
    return this.findByIdUseCase.execute(id);
  }

  @Get(':id/with-fields')
  async getByIdWithFields(
    @Param('id') id: string,
  ): Promise<(Opportunity & { fields: Record<string, unknown> }) | null> {
    return this.findByIdWithFieldsUseCase.execute(id);
  }


  @Post()
  async create(@Body() dto: CreateOpportunityDto): Promise<Opportunity> {
    return this.createUseCase.execute(dto);
  }

  @Patch(':id')
  async update(
    @Param('id') id: string,
    @Body() dto: UpdateOpportunityDto,
  ): Promise<Opportunity | null> {
    return this.updateUseCase.execute(id, dto);
  }

  @Delete(':id')
  async remove(@Param('id') id: string): Promise<Opportunity | null> {
    return this.deleteUseCase.execute(id);
  }

}
