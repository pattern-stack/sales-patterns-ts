import { Controller, Get, NotFoundException, Param, ParseUUIDPipe } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiResponse } from '@nestjs/swagger';
import { FindFieldValueByIdUseCase } from './use-cases/find-field_value-by-id.use-case';
import { ListFieldValuesUseCase } from './use-cases/list-field_values.use-case';
import type { FieldValue } from './field_value.entity';

// OPENAPI-3: decorators reference registered schemas by `$ref` because
// CLP DTOs are Zod-derived types (OPENAPI-2 registers them by name at
// onModuleInit). `ErrorResponseDto` is auto-registered by the shared
// registry.
@ApiBearerAuth()
@Controller('field_values')
export class FieldValueController {
  constructor(
    // All routes go through use cases (ADR-003 — no controller → service shortcuts)
    private readonly findByIdUseCase: FindFieldValueByIdUseCase,
    private readonly listUseCase: ListFieldValuesUseCase,
  ) {}

  @ApiOperation({ summary: 'List field_values', operationId: 'listFieldValues' })
  @ApiResponse({
    status: 200,
    schema: { type: 'array', items: { $ref: '#/components/schemas/FieldValueOutputDto' } },
  })
  @ApiResponse({ status: 401, schema: { $ref: '#/components/schemas/ErrorResponseDto' } })
  @Get()
  async getAll(): Promise<FieldValue[]> {
    return this.listUseCase.execute();
  }

  @ApiOperation({ summary: 'Find field_value by id', operationId: 'findFieldValueById' })
  @ApiResponse({ status: 200, schema: { $ref: '#/components/schemas/FieldValueOutputDto' } })
  @ApiResponse({ status: 401, schema: { $ref: '#/components/schemas/ErrorResponseDto' } })
  @ApiResponse({ status: 404, schema: { $ref: '#/components/schemas/ErrorResponseDto' } })
  @ApiParam({ name: 'id', type: 'string', format: 'uuid' })
  @Get(':id')
  async getById(@Param('id', ParseUUIDPipe) id: string): Promise<FieldValue> {
    // Use case throws NotFoundException on null/undefined (D2)
    return this.findByIdUseCase.execute(id);
  }


}
