import { Controller, Get, Post, Patch, Delete, Body, Headers, NotFoundException, Param, ParseUUIDPipe } from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiOperation, ApiParam, ApiResponse } from '@nestjs/swagger';
import { FindPipelineByIdUseCase } from './use-cases/find-pipeline-by-id.use-case';
import { ListPipelinesUseCase } from './use-cases/list-pipelines.use-case';
import { ZodValidationPipe } from '@shared/pipes/zod-validation.pipe';
import { CreatePipelineUseCase } from './use-cases/create-pipeline.use-case';
import { UpdatePipelineUseCase } from './use-cases/update-pipeline.use-case';
import { DeletePipelineUseCase } from './use-cases/delete-pipeline.use-case';
import { CreatePipelineSchema } from './dto/create-pipeline.dto';
import type { CreatePipelineDto } from './dto/create-pipeline.dto';
import { UpdatePipelineSchema } from './dto/update-pipeline.dto';
import type { UpdatePipelineDto } from './dto/update-pipeline.dto';
import type { Pipeline } from './pipeline.entity';

// OPENAPI-3: decorators reference registered schemas by `$ref` because
// CLP DTOs are Zod-derived types (OPENAPI-2 registers them by name at
// onModuleInit). `ErrorResponseDto` is auto-registered by the shared
// registry.
@ApiBearerAuth()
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

  @ApiOperation({ summary: 'List pipelines', operationId: 'listPipelines' })
  @ApiResponse({
    status: 200,
    schema: { type: 'array', items: { $ref: '#/components/schemas/PipelineOutputDto' } },
  })
  @ApiResponse({ status: 401, schema: { $ref: '#/components/schemas/ErrorResponseDto' } })
  @Get()
  async getAll(): Promise<Pipeline[]> {
    return this.listUseCase.execute();
  }

  @ApiOperation({ summary: 'Find pipeline by id', operationId: 'findPipelineById' })
  @ApiResponse({ status: 200, schema: { $ref: '#/components/schemas/PipelineOutputDto' } })
  @ApiResponse({ status: 401, schema: { $ref: '#/components/schemas/ErrorResponseDto' } })
  @ApiResponse({ status: 404, schema: { $ref: '#/components/schemas/ErrorResponseDto' } })
  @ApiParam({ name: 'id', type: 'string', format: 'uuid' })
  @Get(':id')
  async getById(@Param('id', ParseUUIDPipe) id: string): Promise<Pipeline> {
    // Use case throws NotFoundException on null/undefined (D2)
    return this.findByIdUseCase.execute(id);
  }


  @ApiOperation({ summary: 'Create pipeline', operationId: 'createPipeline' })
  @ApiBody({ schema: { $ref: '#/components/schemas/CreatePipelineDto' } })
  @ApiResponse({ status: 201, schema: { $ref: '#/components/schemas/PipelineOutputDto' } })
  @ApiResponse({ status: 400, schema: { $ref: '#/components/schemas/ErrorResponseDto' } })
  @ApiResponse({ status: 401, schema: { $ref: '#/components/schemas/ErrorResponseDto' } })
  @Post()
  async create(
    @Body(new ZodValidationPipe(CreatePipelineSchema)) dto: CreatePipelineDto,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
  ): Promise<Pipeline> {
    return this.createUseCase.execute(dto, { actor: { tenantId, userId } });
  }

  @ApiOperation({ summary: 'Update pipeline', operationId: 'updatePipeline' })
  @ApiBody({ schema: { $ref: '#/components/schemas/UpdatePipelineDto' } })
  @ApiResponse({ status: 200, schema: { $ref: '#/components/schemas/PipelineOutputDto' } })
  @ApiResponse({ status: 400, schema: { $ref: '#/components/schemas/ErrorResponseDto' } })
  @ApiResponse({ status: 401, schema: { $ref: '#/components/schemas/ErrorResponseDto' } })
  @ApiResponse({ status: 404, schema: { $ref: '#/components/schemas/ErrorResponseDto' } })
  @ApiParam({ name: 'id', type: 'string', format: 'uuid' })
  @Patch(':id')
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(UpdatePipelineSchema)) dto: UpdatePipelineDto,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
  ): Promise<Pipeline> {
    const entity = await this.updateUseCase.execute(id, dto, { actor: { tenantId, userId } });
    if (!entity) throw new NotFoundException(`Pipeline ${id} not found`);
    return entity;
  }

  @ApiOperation({ summary: 'Delete pipeline', operationId: 'deletePipeline' })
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
