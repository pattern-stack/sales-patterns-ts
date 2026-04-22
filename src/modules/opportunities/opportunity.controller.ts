import { Controller, Get, Post, Patch, Delete, Body, Headers, NotFoundException, Param, ParseUUIDPipe } from '@nestjs/common';
import { FindOpportunityByIdUseCase } from './use-cases/find-opportunity-by-id.use-case';
import { ListOpportunitiesUseCase } from './use-cases/list-opportunities.use-case';
import { FindOpportunityByIdWithFieldsUseCase } from './use-cases/find-opportunity-by-id-with-fields.use-case';
import { ListOpportunitiesWithFieldsUseCase } from './use-cases/list-opportunities-with-fields.use-case';
import { ZodValidationPipe } from '@shared/pipes/zod-validation.pipe';
import { CreateOpportunityUseCase } from './use-cases/create-opportunity.use-case';
import { UpdateOpportunityUseCase } from './use-cases/update-opportunity.use-case';
import { DeleteOpportunityUseCase } from './use-cases/delete-opportunity.use-case';
import { CreateOpportunitySchema } from './dto/create-opportunity.dto';
import type { CreateOpportunityDto } from './dto/create-opportunity.dto';
import { UpdateOpportunitySchema } from './dto/update-opportunity.dto';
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
  async getById(@Param('id', ParseUUIDPipe) id: string): Promise<Opportunity> {
    // Use case throws NotFoundException on null/undefined (D2)
    return this.findByIdUseCase.execute(id);
  }

  @Get(':id/with-fields')
  async getByIdWithFields(
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<Opportunity & { fields: Record<string, unknown> }> {
    const entity = await this.findByIdWithFieldsUseCase.execute(id);
    if (!entity) throw new NotFoundException(`Opportunity ${id} not found`);
    return entity;
  }


  @Post()
  async create(
    @Body(new ZodValidationPipe(CreateOpportunitySchema)) dto: CreateOpportunityDto,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
  ): Promise<Opportunity> {
    return this.createUseCase.execute(dto, { actor: { tenantId, userId } });
  }

  @Patch(':id')
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(UpdateOpportunitySchema)) dto: UpdateOpportunityDto,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
  ): Promise<Opportunity> {
    const entity = await this.updateUseCase.execute(id, dto, { actor: { tenantId, userId } });
    if (!entity) throw new NotFoundException(`Opportunity ${id} not found`);
    return entity;
  }

  @Delete(':id')
  async remove(
    @Param('id', ParseUUIDPipe) id: string,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
  ): Promise<void> {
    return this.deleteUseCase.execute(id, { actor: { tenantId, userId } });
  }

}
