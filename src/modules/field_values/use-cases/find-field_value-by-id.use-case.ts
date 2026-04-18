import { Injectable } from '@nestjs/common';
import { FieldValueService } from '../field_value.service';
import type { FieldValue } from '../field_value.entity';

@Injectable()
export class FindFieldValueByIdUseCase {
  constructor(private readonly service: FieldValueService) {}

  async execute(id: string): Promise<FieldValue | null> {
    return this.service.findById(id);
  }
}
