import { Controller, Get, Post, Patch, Delete, Body, Headers, NotFoundException, Param, ParseUUIDPipe } from '@nestjs/common';
import { FindSyncRunByIdUseCase } from './use-cases/find-sync_run-by-id.use-case';
import { ListSyncRunsUseCase } from './use-cases/list-sync_runs.use-case';
import { ZodValidationPipe } from '@shared/pipes/zod-validation.pipe';
import { CreateSyncRunUseCase } from './use-cases/create-sync_run.use-case';
import { UpdateSyncRunUseCase } from './use-cases/update-sync_run.use-case';
import { DeleteSyncRunUseCase } from './use-cases/delete-sync_run.use-case';
import { CreateSyncRunSchema } from './dto/create-sync_run.dto';
import type { CreateSyncRunDto } from './dto/create-sync_run.dto';
import { UpdateSyncRunSchema } from './dto/update-sync_run.dto';
import type { UpdateSyncRunDto } from './dto/update-sync_run.dto';
import type { SyncRun } from './sync_run.entity';

@Controller('sync_runs')
export class SyncRunController {
  constructor(
    // All routes go through use cases (ADR-003 — no controller → service shortcuts)
    private readonly findByIdUseCase: FindSyncRunByIdUseCase,
    private readonly listUseCase: ListSyncRunsUseCase,
    private readonly createUseCase: CreateSyncRunUseCase,
    private readonly updateUseCase: UpdateSyncRunUseCase,
    private readonly deleteUseCase: DeleteSyncRunUseCase,
  ) {}

  @Get()
  async getAll(): Promise<SyncRun[]> {
    return this.listUseCase.execute();
  }

  @Get(':id')
  async getById(@Param('id', ParseUUIDPipe) id: string): Promise<SyncRun> {
    // Use case throws NotFoundException on null/undefined (D2)
    return this.findByIdUseCase.execute(id);
  }


  @Post()
  async create(
    @Body(new ZodValidationPipe(CreateSyncRunSchema)) dto: CreateSyncRunDto,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
  ): Promise<SyncRun> {
    return this.createUseCase.execute(dto, { actor: { tenantId, userId } });
  }

  @Patch(':id')
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(UpdateSyncRunSchema)) dto: UpdateSyncRunDto,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
  ): Promise<SyncRun> {
    const entity = await this.updateUseCase.execute(id, dto, { actor: { tenantId, userId } });
    if (!entity) throw new NotFoundException(`SyncRun ${id} not found`);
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
