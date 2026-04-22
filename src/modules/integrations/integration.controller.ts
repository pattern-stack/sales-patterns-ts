import { Controller, Get, Post, Patch, Delete, Body, Headers, NotFoundException, Param, ParseUUIDPipe } from '@nestjs/common';
import { FindIntegrationByIdUseCase } from './use-cases/find-integration-by-id.use-case';
import { ListIntegrationsUseCase } from './use-cases/list-integrations.use-case';
import { ZodValidationPipe } from '@shared/pipes/zod-validation.pipe';
import { CreateIntegrationUseCase } from './use-cases/create-integration.use-case';
import { UpdateIntegrationUseCase } from './use-cases/update-integration.use-case';
import { DeleteIntegrationUseCase } from './use-cases/delete-integration.use-case';
import { CreateIntegrationSchema } from './dto/create-integration.dto';
import type { CreateIntegrationDto } from './dto/create-integration.dto';
import { UpdateIntegrationSchema } from './dto/update-integration.dto';
import type { UpdateIntegrationDto } from './dto/update-integration.dto';
import type { Integration } from './integration.entity';

@Controller('integrations')
export class IntegrationController {
  constructor(
    // All routes go through use cases (ADR-003 — no controller → service shortcuts)
    private readonly findByIdUseCase: FindIntegrationByIdUseCase,
    private readonly listUseCase: ListIntegrationsUseCase,
    private readonly createUseCase: CreateIntegrationUseCase,
    private readonly updateUseCase: UpdateIntegrationUseCase,
    private readonly deleteUseCase: DeleteIntegrationUseCase,
  ) {}

  @Get()
  async getAll(): Promise<Integration[]> {
    return this.listUseCase.execute();
  }

  @Get(':id')
  async getById(@Param('id', ParseUUIDPipe) id: string): Promise<Integration> {
    // Use case throws NotFoundException on null/undefined (D2)
    return this.findByIdUseCase.execute(id);
  }


  @Post()
  async create(
    @Body(new ZodValidationPipe(CreateIntegrationSchema)) dto: CreateIntegrationDto,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
  ): Promise<Integration> {
    return this.createUseCase.execute(dto, { actor: { tenantId, userId } });
  }

  @Patch(':id')
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(UpdateIntegrationSchema)) dto: UpdateIntegrationDto,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
  ): Promise<Integration> {
    const entity = await this.updateUseCase.execute(id, dto, { actor: { tenantId, userId } });
    if (!entity) throw new NotFoundException(`Integration ${id} not found`);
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
