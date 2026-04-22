import { Controller, Get, Post, Patch, Delete, Body, Headers, NotFoundException, Param, ParseUUIDPipe } from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiOperation, ApiParam, ApiResponse } from '@nestjs/swagger';
import { FindSyncSubscriptionByIdUseCase } from './use-cases/find-sync_subscription-by-id.use-case';
import { ListSyncSubscriptionsUseCase } from './use-cases/list-sync_subscriptions.use-case';
import { ZodValidationPipe } from '@shared/pipes/zod-validation.pipe';
import { CreateSyncSubscriptionUseCase } from './use-cases/create-sync_subscription.use-case';
import { UpdateSyncSubscriptionUseCase } from './use-cases/update-sync_subscription.use-case';
import { DeleteSyncSubscriptionUseCase } from './use-cases/delete-sync_subscription.use-case';
import { CreateSyncSubscriptionSchema } from './dto/create-sync_subscription.dto';
import type { CreateSyncSubscriptionDto } from './dto/create-sync_subscription.dto';
import { UpdateSyncSubscriptionSchema } from './dto/update-sync_subscription.dto';
import type { UpdateSyncSubscriptionDto } from './dto/update-sync_subscription.dto';
import type { SyncSubscription } from './sync_subscription.entity';

// OPENAPI-3: decorators reference registered schemas by `$ref` because
// CLP DTOs are Zod-derived types (OPENAPI-2 registers them by name at
// onModuleInit). `ErrorResponseDto` is auto-registered by the shared
// registry.
@ApiBearerAuth()
@Controller('sync_subscriptions')
export class SyncSubscriptionController {
  constructor(
    // All routes go through use cases (ADR-003 — no controller → service shortcuts)
    private readonly findByIdUseCase: FindSyncSubscriptionByIdUseCase,
    private readonly listUseCase: ListSyncSubscriptionsUseCase,
    private readonly createUseCase: CreateSyncSubscriptionUseCase,
    private readonly updateUseCase: UpdateSyncSubscriptionUseCase,
    private readonly deleteUseCase: DeleteSyncSubscriptionUseCase,
  ) {}

  @ApiOperation({ summary: 'List sync_subscriptions', operationId: 'listSyncSubscriptions' })
  @ApiResponse({
    status: 200,
    schema: { type: 'array', items: { $ref: '#/components/schemas/SyncSubscriptionOutputDto' } },
  })
  @ApiResponse({ status: 401, schema: { $ref: '#/components/schemas/ErrorResponseDto' } })
  @Get()
  async getAll(): Promise<SyncSubscription[]> {
    return this.listUseCase.execute();
  }

  @ApiOperation({ summary: 'Find sync_subscription by id', operationId: 'findSyncSubscriptionById' })
  @ApiResponse({ status: 200, schema: { $ref: '#/components/schemas/SyncSubscriptionOutputDto' } })
  @ApiResponse({ status: 401, schema: { $ref: '#/components/schemas/ErrorResponseDto' } })
  @ApiResponse({ status: 404, schema: { $ref: '#/components/schemas/ErrorResponseDto' } })
  @ApiParam({ name: 'id', type: 'string', format: 'uuid' })
  @Get(':id')
  async getById(@Param('id', ParseUUIDPipe) id: string): Promise<SyncSubscription> {
    // Use case throws NotFoundException on null/undefined (D2)
    return this.findByIdUseCase.execute(id);
  }


  @ApiOperation({ summary: 'Create sync_subscription', operationId: 'createSyncSubscription' })
  @ApiBody({ schema: { $ref: '#/components/schemas/CreateSyncSubscriptionDto' } })
  @ApiResponse({ status: 201, schema: { $ref: '#/components/schemas/SyncSubscriptionOutputDto' } })
  @ApiResponse({ status: 400, schema: { $ref: '#/components/schemas/ErrorResponseDto' } })
  @ApiResponse({ status: 401, schema: { $ref: '#/components/schemas/ErrorResponseDto' } })
  @Post()
  async create(
    @Body(new ZodValidationPipe(CreateSyncSubscriptionSchema)) dto: CreateSyncSubscriptionDto,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
  ): Promise<SyncSubscription> {
    return this.createUseCase.execute(dto, { actor: { tenantId, userId } });
  }

  @ApiOperation({ summary: 'Update sync_subscription', operationId: 'updateSyncSubscription' })
  @ApiBody({ schema: { $ref: '#/components/schemas/UpdateSyncSubscriptionDto' } })
  @ApiResponse({ status: 200, schema: { $ref: '#/components/schemas/SyncSubscriptionOutputDto' } })
  @ApiResponse({ status: 400, schema: { $ref: '#/components/schemas/ErrorResponseDto' } })
  @ApiResponse({ status: 401, schema: { $ref: '#/components/schemas/ErrorResponseDto' } })
  @ApiResponse({ status: 404, schema: { $ref: '#/components/schemas/ErrorResponseDto' } })
  @ApiParam({ name: 'id', type: 'string', format: 'uuid' })
  @Patch(':id')
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(UpdateSyncSubscriptionSchema)) dto: UpdateSyncSubscriptionDto,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
  ): Promise<SyncSubscription> {
    const entity = await this.updateUseCase.execute(id, dto, { actor: { tenantId, userId } });
    if (!entity) throw new NotFoundException(`SyncSubscription ${id} not found`);
    return entity;
  }

  @ApiOperation({ summary: 'Delete sync_subscription', operationId: 'deleteSyncSubscription' })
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
