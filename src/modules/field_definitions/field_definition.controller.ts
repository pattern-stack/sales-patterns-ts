import { Controller, Get, NotFoundException, Param, ParseUUIDPipe } from '@nestjs/common';
import { FindFieldDefinitionByIdUseCase } from './use-cases/find-field_definition-by-id.use-case';
import { ListFieldDefinitionsUseCase } from './use-cases/list-field_definitions.use-case';
import type { FieldDefinition } from './field_definition.entity';

@Controller('field_definitions')
export class FieldDefinitionController {
  constructor(
    // All routes go through use cases (ADR-003 — no controller → service shortcuts)
    private readonly findByIdUseCase: FindFieldDefinitionByIdUseCase,
    private readonly listUseCase: ListFieldDefinitionsUseCase,
  ) {}

  @Get()
  async getAll(): Promise<FieldDefinition[]> {
    return this.listUseCase.execute();
  }

  @Get(':id')
  async getById(@Param('id', ParseUUIDPipe) id: string): Promise<FieldDefinition> {
    // Use case throws NotFoundException on null/undefined (D2)
    return this.findByIdUseCase.execute(id);
  }


}
