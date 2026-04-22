import { Controller, Get, NotFoundException, Param, ParseUUIDPipe } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiResponse } from '@nestjs/swagger';
import { FindFieldDefinitionByIdUseCase } from './use-cases/find-field_definition-by-id.use-case';
import { ListFieldDefinitionsUseCase } from './use-cases/list-field_definitions.use-case';
import type { FieldDefinition } from './field_definition.entity';

// OPENAPI-3: decorators reference registered schemas by `$ref` because
// CLP DTOs are Zod-derived types (OPENAPI-2 registers them by name at
// onModuleInit). `ErrorResponseDto` is auto-registered by the shared
// registry.
@ApiBearerAuth()
@Controller('field_definitions')
export class FieldDefinitionController {
  constructor(
    // All routes go through use cases (ADR-003 — no controller → service shortcuts)
    private readonly findByIdUseCase: FindFieldDefinitionByIdUseCase,
    private readonly listUseCase: ListFieldDefinitionsUseCase,
  ) {}

  @ApiOperation({ summary: 'List field_definitions', operationId: 'listFieldDefinitions' })
  @ApiResponse({
    status: 200,
    schema: { type: 'array', items: { $ref: '#/components/schemas/FieldDefinitionOutputDto' } },
  })
  @ApiResponse({ status: 401, schema: { $ref: '#/components/schemas/ErrorResponseDto' } })
  @Get()
  async getAll(): Promise<FieldDefinition[]> {
    return this.listUseCase.execute();
  }

  @ApiOperation({ summary: 'Find field_definition by id', operationId: 'findFieldDefinitionById' })
  @ApiResponse({ status: 200, schema: { $ref: '#/components/schemas/FieldDefinitionOutputDto' } })
  @ApiResponse({ status: 401, schema: { $ref: '#/components/schemas/ErrorResponseDto' } })
  @ApiResponse({ status: 404, schema: { $ref: '#/components/schemas/ErrorResponseDto' } })
  @ApiParam({ name: 'id', type: 'string', format: 'uuid' })
  @Get(':id')
  async getById(@Param('id', ParseUUIDPipe) id: string): Promise<FieldDefinition> {
    // Use case throws NotFoundException on null/undefined (D2)
    return this.findByIdUseCase.execute(id);
  }


}
