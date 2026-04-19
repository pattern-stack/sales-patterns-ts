import { Controller, Get, Post, Patch, Delete, Body, Param } from '@nestjs/common';
import { FindStageByIdUseCase } from './use-cases/find-stage-by-id.use-case';
import { ListStagesUseCase } from './use-cases/list-stages.use-case';
import { CreateStageUseCase } from './use-cases/create-stage.use-case';
import { UpdateStageUseCase } from './use-cases/update-stage.use-case';
import { DeleteStageUseCase } from './use-cases/delete-stage.use-case';
import type { CreateStageDto } from './dto/create-stage.dto';
import type { UpdateStageDto } from './dto/update-stage.dto';
import type { Stage } from './stage.entity';

@Controller('stages')
export class StageController {
  constructor(
    // All routes go through use cases (ADR-003 — no controller → service shortcuts)
    private readonly findByIdUseCase: FindStageByIdUseCase,
    private readonly listUseCase: ListStagesUseCase,
    private readonly createUseCase: CreateStageUseCase,
    private readonly updateUseCase: UpdateStageUseCase,
    private readonly deleteUseCase: DeleteStageUseCase,
  ) {}

  @Get()
  async getAll(): Promise<Stage[]> {
    return this.listUseCase.execute();
  }

  @Get(':id')
  async getById(@Param('id') id: string): Promise<Stage | null> {
    return this.findByIdUseCase.execute(id);
  }

  @Post()
  async create(@Body() dto: CreateStageDto): Promise<Stage> {
    return this.createUseCase.execute(dto);
  }

  @Patch(':id')
  async update(
    @Param('id') id: string,
    @Body() dto: UpdateStageDto,
  ): Promise<Stage | null> {
    return this.updateUseCase.execute(id, dto);
  }

  @Delete(':id')
  async remove(@Param('id') id: string): Promise<void> {
    return this.deleteUseCase.execute(id);
  }

}
