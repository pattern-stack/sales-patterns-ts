import { Controller, Get, Post, Patch, Delete, Body, Headers, NotFoundException, Param, ParseUUIDPipe } from '@nestjs/common';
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

  @Get()
  async getAll(): Promise<SyncSubscription[]> {
    return this.listUseCase.execute();
  }

  @Get(':id')
  async getById(@Param('id', ParseUUIDPipe) id: string): Promise<SyncSubscription> {
    // Use case throws NotFoundException on null/undefined (D2)
    return this.findByIdUseCase.execute(id);
  }


  @Post()
  async create(
    @Body(new ZodValidationPipe(CreateSyncSubscriptionSchema)) dto: CreateSyncSubscriptionDto,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
  ): Promise<SyncSubscription> {
    return this.createUseCase.execute(dto, { actor: { tenantId, userId } });
  }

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

  @Delete(':id')
  async remove(
    @Param('id', ParseUUIDPipe) id: string,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
  ): Promise<void> {
    return this.deleteUseCase.execute(id, { actor: { tenantId, userId } });
  }

}
