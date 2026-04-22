import { Injectable } from '@nestjs/common';
import { RecordTypeService } from '../record_type.service';
import type { UpdateRecordTypeDto } from '../dto/update-record_type.dto';
import type { RecordType } from '../record_type.entity';

@Injectable()
export class UpdateRecordTypeUseCase {
  constructor(private readonly service: RecordTypeService) {}

  async execute(
    id: string,
    dto: UpdateRecordTypeDto,
    _opts?: { actor?: { tenantId?: string | null; userId?: string } },
  ): Promise<RecordType | null> {
    return this.service.update(id, dto);
  }
}
