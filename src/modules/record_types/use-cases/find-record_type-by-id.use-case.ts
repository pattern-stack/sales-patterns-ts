import { Injectable } from '@nestjs/common';
import { RecordTypeService } from '../record_type.service';
import type { RecordType } from '../record_type.entity';

@Injectable()
export class FindRecordTypeByIdUseCase {
  constructor(private readonly service: RecordTypeService) {}

  async execute(id: string): Promise<RecordType | null> {
    return this.service.findById(id);
  }
}
