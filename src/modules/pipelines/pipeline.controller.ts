import { Controller, Get, Post, Patch, Delete, Body, Param } from '@nestjs/common';
import { FindPipelineByIdUseCase } from './use-cases/find-pipeline-by-id.use-case';
import { ListPipelinesUseCase } from './use-cases/list-pipelines.use-case';
import { CreatePipelineUseCase } from './use-cases/create-pipeline.use-case';
import { UpdatePipelineUseCase } from './use-cases/update-pipeline.use-case';
import { DeletePipelineUseCase } from './use-cases/delete-pipeline.use-case';
import type { CreatePipelineDto } from './dto/create-pipeline.dto';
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
  async getById(@Param('id') id: string): Promise<Pipeline | null> {
    return this.findByIdUseCase.execute(id);
  }

  @Post()
  async create(@Body() dto: CreatePipelineDto): Promise<Pipeline> {
    return this.createUseCase.execute(dto);
  }

  @Patch(':id')
  async update(
    @Param('id') id: string,
    @Body() dto: UpdatePipelineDto,
  ): Promise<Pipeline | null> {
    return this.updateUseCase.execute(id, dto);
  }

  @Delete(':id')
  async remove(@Param('id') id: string): Promise<void> {
    return this.deleteUseCase.execute(id);
  }

}
