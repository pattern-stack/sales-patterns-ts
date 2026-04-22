import { Controller, Get, Post, Patch, Delete, Body, Headers, NotFoundException, Param, ParseUUIDPipe } from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiOperation, ApiParam, ApiResponse } from '@nestjs/swagger';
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

// OPENAPI-3: decorators reference registered schemas by `$ref` because
// CLP DTOs are Zod-derived types (OPENAPI-2 registers them by name at
// onModuleInit). `ErrorResponseDto` is auto-registered by the shared
// registry.
@ApiBearerAuth()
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

  @ApiOperation({ summary: 'List sync_runs', operationId: 'listSyncRuns' })
  @ApiResponse({
    status: 200,
    schema: { type: 'array', items: { $ref: '#/components/schemas/SyncRunOutputDto' } },
  })
  @ApiResponse({ status: 401, schema: { $ref: '#/components/schemas/ErrorResponseDto' } })
  @Get()
  async getAll(): Promise<SyncRun[]> {
    return this.listUseCase.execute();
  }

  @ApiOperation({ summary: 'Find sync_run by id', operationId: 'findSyncRunById' })
  @ApiResponse({ status: 200, schema: { $ref: '#/components/schemas/SyncRunOutputDto' } })
  @ApiResponse({ status: 401, schema: { $ref: '#/components/schemas/ErrorResponseDto' } })
  @ApiResponse({ status: 404, schema: { $ref: '#/components/schemas/ErrorResponseDto' } })
  @ApiParam({ name: 'id', type: 'string', format: 'uuid' })
  @Get(':id')
  async getById(@Param('id', ParseUUIDPipe) id: string): Promise<SyncRun> {
    // Use case throws NotFoundException on null/undefined (D2)
    return this.findByIdUseCase.execute(id);
  }


  @ApiOperation({ summary: 'Create sync_run', operationId: 'createSyncRun' })
  @ApiBody({ schema: { $ref: '#/components/schemas/CreateSyncRunDto' } })
  @ApiResponse({ status: 201, schema: { $ref: '#/components/schemas/SyncRunOutputDto' } })
  @ApiResponse({ status: 400, schema: { $ref: '#/components/schemas/ErrorResponseDto' } })
  @ApiResponse({ status: 401, schema: { $ref: '#/components/schemas/ErrorResponseDto' } })
  @Post()
  async create(
    @Body(new ZodValidationPipe(CreateSyncRunSchema)) dto: CreateSyncRunDto,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
  ): Promise<SyncRun> {
    return this.createUseCase.execute(dto, { actor: { tenantId, userId } });
  }

  @ApiOperation({ summary: 'Update sync_run', operationId: 'updateSyncRun' })
  @ApiBody({ schema: { $ref: '#/components/schemas/UpdateSyncRunDto' } })
  @ApiResponse({ status: 200, schema: { $ref: '#/components/schemas/SyncRunOutputDto' } })
  @ApiResponse({ status: 400, schema: { $ref: '#/components/schemas/ErrorResponseDto' } })
  @ApiResponse({ status: 401, schema: { $ref: '#/components/schemas/ErrorResponseDto' } })
  @ApiResponse({ status: 404, schema: { $ref: '#/components/schemas/ErrorResponseDto' } })
  @ApiParam({ name: 'id', type: 'string', format: 'uuid' })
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

  @ApiOperation({ summary: 'Delete sync_run', operationId: 'deleteSyncRun' })
  @ApiResponse({ status: 204 })
  @ApiResponse({ status: 401, schema: { $ref: '#/components/schemas/ErrorResponseDto' } })
  @ApiResponse({ status: 404, schema: { $ref: '#/components/schemas/ErrorResponseDto' } })
  @ApiParam({ name: 'id', type: 'string', format: 'uuid' })
  @Delete(':id')
  async remove(
    @Param('id', ParseUUIDPipe) id: string,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
  ): Promise<void> {
    return this.deleteUseCase.execute(id, { actor: { tenantId, userId } });
  }

}
