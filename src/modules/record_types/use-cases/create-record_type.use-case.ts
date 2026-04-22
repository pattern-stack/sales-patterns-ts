import { Injectable } from '@nestjs/common';
import { RecordTypeService } from '../record_type.service';
import type { CreateRecordTypeDto } from '../dto/create-record_type.dto';
import type { RecordType } from '../record_type.entity';

@Injectable()
export class CreateRecordTypeUseCase {
  constructor(private readonly service: RecordTypeService) {}

  async execute(
    dto: CreateRecordTypeDto,
    _opts?: { actor?: { tenantId?: string | null; userId?: string } },
  ): Promise<RecordType> {
    return this.service.create(dto);
  }
}
