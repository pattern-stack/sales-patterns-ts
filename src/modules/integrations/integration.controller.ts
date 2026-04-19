import { Controller, Get, Post, Patch, Delete, Body, Param } from '@nestjs/common';
import type { Integration } from './integration.entity';
import { FindIntegrationByIdUseCase } from './use-cases/find-integration-by-id.use-case';
import { ListIntegrationsUseCase } from './use-cases/list-integrations.use-case';
import { CreateIntegrationUseCase } from './use-cases/create-integration.use-case';
import { UpdateIntegrationUseCase } from './use-cases/update-integration.use-case';
import { DeleteIntegrationUseCase } from './use-cases/delete-integration.use-case';
import type { CreateIntegrationDto } from './dto/create-integration.dto';
import type { UpdateIntegrationDto } from './dto/update-integration.dto';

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
  async getById(@Param('id') id: string): Promise<Integration | null> {
    return this.findByIdUseCase.execute(id);
  }

  @Post()
  async create(@Body() dto: CreateIntegrationDto): Promise<Integration> {
    return this.createUseCase.execute(dto);
  }

  @Patch(':id')
  async update(
    @Param('id') id: string,
    @Body() dto: UpdateIntegrationDto,
  ): Promise<Integration | null> {
    return this.updateUseCase.execute(id, dto);
  }

  @Delete(':id')
  async remove(@Param('id') id: string): Promise<void> {
    return this.deleteUseCase.execute(id);
  }

}
