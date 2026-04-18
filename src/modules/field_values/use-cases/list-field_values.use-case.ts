import { Injectable } from '@nestjs/common';
import { FieldValueService } from '../field_value.service';
import type { FieldValue } from '../field_value.entity';

@Injectable()
export class ListFieldValuesUseCase {
  constructor(private readonly service: FieldValueService) {}

  async execute(): Promise<FieldValue[]> {
    return this.service.list();
  }
}
