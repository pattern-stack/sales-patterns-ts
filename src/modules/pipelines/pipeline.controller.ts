import { Controller, Get, Post, Patch, Delete, Body, Headers, NotFoundException, Param, ParseUUIDPipe } from '@nestjs/common';
import { FindPipelineByIdUseCase } from './use-cases/find-pipeline-by-id.use-case';
import { ListPipelinesUseCase } from './use-cases/list-pipelines.use-case';
import { ZodValidationPipe } from '@shared/pipes/zod-validation.pipe';
import { CreatePipelineUseCase } from './use-cases/create-pipeline.use-case';
import { UpdatePipelineUseCase } from './use-cases/update-pipeline.use-case';
import { DeletePipelineUseCase } from './use-cases/delete-pipeline.use-case';
import { CreatePipelineSchema } from './dto/create-pipeline.dto';
import type { CreatePipelineDto } from './dto/create-pipeline.dto';
import { UpdatePipelineSchema } from './dto/update-pipeline.dto';
import type { UpdatePipelineDto } from './dto/update-pipeline.dto';
import type { Pipeline } from './pipeline.entity';

@Controller('pipelines')
export class PipelineController {
  constructor(
    // All routes go through use cases (ADR-003 — no controller → service shortcuts)
    private readonly findByIdUseCase: FindPipelineByIdUseCase,
    private readonly listUseCase: ListPipelinesUseCase,
    private readonly createUseCase: CreatePipelineUseCase,
    private readonly updateUseCase: UpdatePipelineUseCase,
    private readonly deleteUseCase: DeletePipelineUseCase,
  ) {}

  @Get()
  async getAll(): Promise<Pipeline[]> {
    return this.listUseCase.execute();
  }

  @Get(':id')
  async getById(@Param('id', ParseUUIDPipe) id: string): Promise<Pipeline> {
    // Use case throws NotFoundException on null/undefined (D2)
    return this.findByIdUseCase.execute(id);
  }


  @Post()
  async create(
    @Body(new ZodValidationPipe(CreatePipelineSchema)) dto: CreatePipelineDto,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
  ): Promise<Pipeline> {
    return this.createUseCase.execute(dto, { actor: { tenantId, userId } });
  }

  @Patch(':id')
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(UpdatePipelineSchema)) dto: UpdatePipelineDto,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
  ): Promise<Pipeline> {
    const entity = await this.updateUseCase.execute(id, dto, { actor: { tenantId, userId } });
    if (!entity) throw new NotFoundException(`Pipeline ${id} not found`);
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
