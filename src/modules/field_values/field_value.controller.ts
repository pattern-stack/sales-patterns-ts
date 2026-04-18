import { Controller, Get, Param } from '@nestjs/common';
import { FindFieldValueByIdUseCase } from './use-cases/find-field_value-by-id.use-case';
import { ListFieldValuesUseCase } from './use-cases/list-field_values.use-case';
import type { FieldValue } from './field_value.entity';
// Write use cases must be hand-written. Import them here when ready.

@Controller('field_values')
export class FieldValueController {
  constructor(
    // All routes go through use cases (ADR-003 — no controller → service shortcuts)
    private readonly findByIdUseCase: FindFieldValueByIdUseCase,
    private readonly listUseCase: ListFieldValuesUseCase,
    // TODO: inject hand-written write use cases here
  ) {}

  @Get()
  async getAll(): Promise<FieldValue[]> {
    return this.listUseCase.execute();
  }

  @Get(':id')
  async getById(@Param('id') id: string): Promise<FieldValue | null> {
    return this.findByIdUseCase.execute(id);
  }

  // TODO: Add write routes. Each must call a hand-written use case, not the service.
  // Example:
  // @Post()
  // async create(@Body() dto: CreateFieldValueDto): Promise<FieldValue> {
  //   return this.createUseCase.execute(dto);
  // }
}
