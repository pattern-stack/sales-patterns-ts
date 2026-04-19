import { Controller, Get, Post, Patch, Delete, Body, NotFoundException, Param, ParseUUIDPipe } from '@nestjs/common';
import { FindSyncRunItemByIdUseCase } from './use-cases/find-sync_run_item-by-id.use-case';
import { ListSyncRunItemsUseCase } from './use-cases/list-sync_run_items.use-case';
import { ZodValidationPipe } from '@shared/pipes/zod-validation.pipe';
import { CreateSyncRunItemUseCase } from './use-cases/create-sync_run_item.use-case';
import { UpdateSyncRunItemUseCase } from './use-cases/update-sync_run_item.use-case';
import { DeleteSyncRunItemUseCase } from './use-cases/delete-sync_run_item.use-case';
import { CreateSyncRunItemSchema } from './dto/create-sync_run_item.dto';
import type { CreateSyncRunItemDto } from './dto/create-sync_run_item.dto';
import { UpdateSyncRunItemSchema } from './dto/update-sync_run_item.dto';
import type { UpdateSyncRunItemDto } from './dto/update-sync_run_item.dto';
import type { SyncRunItem } from './sync_run_item.entity';

@Controller('sync_run_items')
export class SyncRunItemController {
  constructor(
    // All routes go through use cases (ADR-003 — no controller → service shortcuts)
    private readonly findByIdUseCase: FindSyncRunItemByIdUseCase,
    private readonly listUseCase: ListSyncRunItemsUseCase,
    private readonly createUseCase: CreateSyncRunItemUseCase,
    private readonly updateUseCase: UpdateSyncRunItemUseCase,
    private readonly deleteUseCase: DeleteSyncRunItemUseCase,
  ) {}

  @Get()
  async getAll(): Promise<SyncRunItem[]> {
    return this.listUseCase.execute();
  }

  @Get(':id')
  async getById(@Param('id', ParseUUIDPipe) id: string): Promise<SyncRunItem> {
    // Use case throws NotFoundException on null/undefined (D2)
    return this.findByIdUseCase.execute(id);
  }


  @Post()
  async create(
    @Body(new ZodValidationPipe(CreateSyncRunItemSchema)) dto: CreateSyncRunItemDto,
  ): Promise<SyncRunItem> {
    return this.createUseCase.execute(dto);
  }

  @Patch(':id')
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(UpdateSyncRunItemSchema)) dto: UpdateSyncRunItemDto,
  ): Promise<SyncRunItem> {
    const entity = await this.updateUseCase.execute(id, dto);
    if (!entity) throw new NotFoundException(`SyncRunItem ${id} not found`);
    return entity;
  }

  @Delete(':id')
  async remove(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.deleteUseCase.execute(id);
  }

}
