import { Injectable } from '@nestjs/common';
import { RecordTypeService } from '../record_type.service';
import type { RecordType } from '../record_type.entity';

@Injectable()
export class ListRecordTypesUseCase {
  constructor(private readonly service: RecordTypeService) {}

  async execute(): Promise<RecordType[]> {
    return this.service.list();
  }
}
