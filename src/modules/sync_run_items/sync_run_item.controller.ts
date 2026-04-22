import { Controller, Get, Post, Patch, Delete, Body, Headers, NotFoundException, Param, ParseUUIDPipe } from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiOperation, ApiParam, ApiResponse } from '@nestjs/swagger';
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

// OPENAPI-3: decorators reference registered schemas by `$ref` because
// CLP DTOs are Zod-derived types (OPENAPI-2 registers them by name at
// onModuleInit). `ErrorResponseDto` is auto-registered by the shared
// registry.
@ApiBearerAuth()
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

  @ApiOperation({ summary: 'List sync_run_items', operationId: 'listSyncRunItems' })
  @ApiResponse({
    status: 200,
    schema: { type: 'array', items: { $ref: '#/components/schemas/SyncRunItemOutputDto' } },
  })
  @ApiResponse({ status: 401, schema: { $ref: '#/components/schemas/ErrorResponseDto' } })
  @Get()
  async getAll(): Promise<SyncRunItem[]> {
    return this.listUseCase.execute();
  }

  @ApiOperation({ summary: 'Find sync_run_item by id', operationId: 'findSyncRunItemById' })
  @ApiResponse({ status: 200, schema: { $ref: '#/components/schemas/SyncRunItemOutputDto' } })
  @ApiResponse({ status: 401, schema: { $ref: '#/components/schemas/ErrorResponseDto' } })
  @ApiResponse({ status: 404, schema: { $ref: '#/components/schemas/ErrorResponseDto' } })
  @ApiParam({ name: 'id', type: 'string', format: 'uuid' })
  @Get(':id')
  async getById(@Param('id', ParseUUIDPipe) id: string): Promise<SyncRunItem> {
    // Use case throws NotFoundException on null/undefined (D2)
    return this.findByIdUseCase.execute(id);
  }


  @ApiOperation({ summary: 'Create sync_run_item', operationId: 'createSyncRunItem' })
  @ApiBody({ schema: { $ref: '#/components/schemas/CreateSyncRunItemDto' } })
  @ApiResponse({ status: 201, schema: { $ref: '#/components/schemas/SyncRunItemOutputDto' } })
  @ApiResponse({ status: 400, schema: { $ref: '#/components/schemas/ErrorResponseDto' } })
  @ApiResponse({ status: 401, schema: { $ref: '#/components/schemas/ErrorResponseDto' } })
  @Post()
  async create(
    @Body(new ZodValidationPipe(CreateSyncRunItemSchema)) dto: CreateSyncRunItemDto,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
  ): Promise<SyncRunItem> {
    return this.createUseCase.execute(dto, { actor: { tenantId, userId } });
  }

  @ApiOperation({ summary: 'Update sync_run_item', operationId: 'updateSyncRunItem' })
  @ApiBody({ schema: { $ref: '#/components/schemas/UpdateSyncRunItemDto' } })
  @ApiResponse({ status: 200, schema: { $ref: '#/components/schemas/SyncRunItemOutputDto' } })
  @ApiResponse({ status: 400, schema: { $ref: '#/components/schemas/ErrorResponseDto' } })
  @ApiResponse({ status: 401, schema: { $ref: '#/components/schemas/ErrorResponseDto' } })
  @ApiResponse({ status: 404, schema: { $ref: '#/components/schemas/ErrorResponseDto' } })
  @ApiParam({ name: 'id', type: 'string', format: 'uuid' })
  @Patch(':id')
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(UpdateSyncRunItemSchema)) dto: UpdateSyncRunItemDto,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
  ): Promise<SyncRunItem> {
    const entity = await this.updateUseCase.execute(id, dto, { actor: { tenantId, userId } });
    if (!entity) throw new NotFoundException(`SyncRunItem ${id} not found`);
    return entity;
  }

  @ApiOperation({ summary: 'Delete sync_run_item', operationId: 'deleteSyncRunItem' })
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
