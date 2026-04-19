import { Controller, Get, Post, Patch, Delete, Body, NotFoundException, Param, ParseUUIDPipe } from '@nestjs/common';
import { FindStageByIdUseCase } from './use-cases/find-stage-by-id.use-case';
import { ListStagesUseCase } from './use-cases/list-stages.use-case';
import { ZodValidationPipe } from '@shared/pipes/zod-validation.pipe';
import { CreateStageUseCase } from './use-cases/create-stage.use-case';
import { UpdateStageUseCase } from './use-cases/update-stage.use-case';
import { DeleteStageUseCase } from './use-cases/delete-stage.use-case';
import { CreateStageSchema } from './dto/create-stage.dto';
import type { CreateStageDto } from './dto/create-stage.dto';
import { UpdateStageSchema } from './dto/update-stage.dto';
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
  async getById(@Param('id', ParseUUIDPipe) id: string): Promise<Stage> {
    // Use case throws NotFoundException on null/undefined (D2)
    return this.findByIdUseCase.execute(id);
  }


  @Post()
  async create(
    @Body(new ZodValidationPipe(CreateStageSchema)) dto: CreateStageDto,
  ): Promise<Stage> {
    return this.createUseCase.execute(dto);
  }

  @Patch(':id')
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(UpdateStageSchema)) dto: UpdateStageDto,
  ): Promise<Stage> {
    const entity = await this.updateUseCase.execute(id, dto);
    if (!entity) throw new NotFoundException(`Stage ${id} not found`);
    return entity;
  }

  @Delete(':id')
  async remove(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.deleteUseCase.execute(id);
  }

}
