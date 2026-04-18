import { Injectable } from '@nestjs/common';
import { FieldDefinitionService } from '../field_definition.service';
import type { FieldDefinition } from '../field_definition.entity';

@Injectable()
export class FindFieldDefinitionByIdUseCase {
  constructor(private readonly service: FieldDefinitionService) {}

  async execute(id: string): Promise<FieldDefinition | null> {
    return this.service.findById(id);
  }
}
