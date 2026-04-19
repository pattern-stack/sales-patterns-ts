import { Injectable, NotFoundException } from '@nestjs/common';
import { RecordTypeService } from '../record_type.service';
import type { RecordType } from '../record_type.entity';

@Injectable()
export class FindRecordTypeByIdUseCase {
  constructor(private readonly service: RecordTypeService) {}

  async execute(id: string): Promise<RecordType> {
    const entity = await this.service.findById(id);
    if (entity === null || entity === undefined) {
      throw new NotFoundException(`RecordType not found: ${id}`);
    }
    return entity;
  }
}
