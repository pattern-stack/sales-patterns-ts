import { Controller, Get, Post, Patch, Delete, Body, Headers, NotFoundException, Param, ParseUUIDPipe } from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiOperation, ApiParam, ApiResponse } from '@nestjs/swagger';
import { FindIntegrationByIdUseCase } from './use-cases/find-integration-by-id.use-case';
import { ListIntegrationsUseCase } from './use-cases/list-integrations.use-case';
import { ZodValidationPipe } from '@shared/pipes/zod-validation.pipe';
import { CreateIntegrationUseCase } from './use-cases/create-integration.use-case';
import { UpdateIntegrationUseCase } from './use-cases/update-integration.use-case';
import { DeleteIntegrationUseCase } from './use-cases/delete-integration.use-case';
import { CreateIntegrationSchema } from './dto/create-integration.dto';
import type { CreateIntegrationDto } from './dto/create-integration.dto';
import { UpdateIntegrationSchema } from './dto/update-integration.dto';
import type { UpdateIntegrationDto } from './dto/update-integration.dto';
import type { Integration } from './integration.entity';

// OPENAPI-3: decorators reference registered schemas by `$ref` because
// CLP DTOs are Zod-derived types (OPENAPI-2 registers them by name at
// onModuleInit). `ErrorResponseDto` is auto-registered by the shared
// registry.
@ApiBearerAuth()
@Controller('integrations')
export class IntegrationController {
  constructor(
    // All routes go through use cases (ADR-003 — no controller → service shortcuts)
    private readonly findByIdUseCase: FindIntegrationByIdUseCase,
    private readonly listUseCase: ListIntegrationsUseCase,
    private readonly createUseCase: CreateIntegrationUseCase,
    private readonly updateUseCase: UpdateIntegrationUseCase,
    private readonly deleteUseCase: DeleteIntegrationUseCase,
  ) {}

  @ApiOperation({ summary: 'List integrations', operationId: 'listIntegrations' })
  @ApiResponse({
    status: 200,
    schema: { type: 'array', items: { $ref: '#/components/schemas/IntegrationOutputDto' } },
  })
  @ApiResponse({ status: 401, schema: { $ref: '#/components/schemas/ErrorResponseDto' } })
  @Get()
  async getAll(): Promise<Integration[]> {
    return this.listUseCase.execute();
  }

  @ApiOperation({ summary: 'Find integration by id', operationId: 'findIntegrationById' })
  @ApiResponse({ status: 200, schema: { $ref: '#/components/schemas/IntegrationOutputDto' } })
  @ApiResponse({ status: 401, schema: { $ref: '#/components/schemas/ErrorResponseDto' } })
  @ApiResponse({ status: 404, schema: { $ref: '#/components/schemas/ErrorResponseDto' } })
  @ApiParam({ name: 'id', type: 'string', format: 'uuid' })
  @Get(':id')
  async getById(@Param('id', ParseUUIDPipe) id: string): Promise<Integration> {
    // Use case throws NotFoundException on null/undefined (D2)
    return this.findByIdUseCase.execute(id);
  }


  @ApiOperation({ summary: 'Create integration', operationId: 'createIntegration' })
  @ApiBody({ schema: { $ref: '#/components/schemas/CreateIntegrationDto' } })
  @ApiResponse({ status: 201, schema: { $ref: '#/components/schemas/IntegrationOutputDto' } })
  @ApiResponse({ status: 400, schema: { $ref: '#/components/schemas/ErrorResponseDto' } })
  @ApiResponse({ status: 401, schema: { $ref: '#/components/schemas/ErrorResponseDto' } })
  @Post()
  async create(
    @Body(new ZodValidationPipe(CreateIntegrationSchema)) dto: CreateIntegrationDto,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
  ): Promise<Integration> {
    return this.createUseCase.execute(dto, { actor: { tenantId, userId } });
  }

  @ApiOperation({ summary: 'Update integration', operationId: 'updateIntegration' })
  @ApiBody({ schema: { $ref: '#/components/schemas/UpdateIntegrationDto' } })
  @ApiResponse({ status: 200, schema: { $ref: '#/components/schemas/IntegrationOutputDto' } })
  @ApiResponse({ status: 400, schema: { $ref: '#/components/schemas/ErrorResponseDto' } })
  @ApiResponse({ status: 401, schema: { $ref: '#/components/schemas/ErrorResponseDto' } })
  @ApiResponse({ status: 404, schema: { $ref: '#/components/schemas/ErrorResponseDto' } })
  @ApiParam({ name: 'id', type: 'string', format: 'uuid' })
  @Patch(':id')
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(UpdateIntegrationSchema)) dto: UpdateIntegrationDto,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
  ): Promise<Integration> {
    const entity = await this.updateUseCase.execute(id, dto, { actor: { tenantId, userId } });
    if (!entity) throw new NotFoundException(`Integration ${id} not found`);
    return entity;
  }

  @ApiOperation({ summary: 'Delete integration', operationId: 'deleteIntegration' })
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
