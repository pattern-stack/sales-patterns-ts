import { Injectable } from '@nestjs/common';
import { FieldDefinitionService } from '../field_definition.service';
import type { FieldDefinition } from '../field_definition.entity';

@Injectable()
export class ListFieldDefinitionsUseCase {
  constructor(private readonly service: FieldDefinitionService) {}

  async execute(): Promise<FieldDefinition[]> {
    return this.service.list();
  }
}
