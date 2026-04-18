import { Controller, Get, Param } from '@nestjs/common';
import { FindFieldDefinitionByIdUseCase } from './use-cases/find-field_definition-by-id.use-case';
import { ListFieldDefinitionsUseCase } from './use-cases/list-field_definitions.use-case';
import type { FieldDefinition } from './field_definition.entity';
// Write use cases must be hand-written. Import them here when ready.

@Controller('field_definitions')
export class FieldDefinitionController {
  constructor(
    // All routes go through use cases (ADR-003 — no controller → service shortcuts)
    private readonly findByIdUseCase: FindFieldDefinitionByIdUseCase,
    private readonly listUseCase: ListFieldDefinitionsUseCase,
    // TODO: inject hand-written write use cases here
  ) {}

  @Get()
  async getAll(): Promise<FieldDefinition[]> {
    return this.listUseCase.execute();
  }

  @Get(':id')
  async getById(@Param('id') id: string): Promise<FieldDefinition | null> {
    return this.findByIdUseCase.execute(id);
  }

  // TODO: Add write routes. Each must call a hand-written use case, not the service.
  // Example:
  // @Post()
  // async create(@Body() dto: CreateFieldDefinitionDto): Promise<FieldDefinition> {
  //   return this.createUseCase.execute(dto);
  // }
}
