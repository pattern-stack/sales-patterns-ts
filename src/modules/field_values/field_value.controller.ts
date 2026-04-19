import { Controller, Get, NotFoundException, Param, ParseUUIDPipe } from '@nestjs/common';
import { FindFieldValueByIdUseCase } from './use-cases/find-field_value-by-id.use-case';
import { ListFieldValuesUseCase } from './use-cases/list-field_values.use-case';
import type { FieldValue } from './field_value.entity';

@Controller('field_values')
export class FieldValueController {
  constructor(
    // All routes go through use cases (ADR-003 — no controller → service shortcuts)
    private readonly findByIdUseCase: FindFieldValueByIdUseCase,
    private readonly listUseCase: ListFieldValuesUseCase,
  ) {}

  @Get()
  async getAll(): Promise<FieldValue[]> {
    return this.listUseCase.execute();
  }

  @Get(':id')
  async getById(@Param('id', ParseUUIDPipe) id: string): Promise<FieldValue> {
    // Use case throws NotFoundException on null/undefined (D2)
    return this.findByIdUseCase.execute(id);
  }


}
