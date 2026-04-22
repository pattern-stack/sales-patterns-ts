import { Injectable } from '@nestjs/common';
import { RecordTypeService } from '../record_type.service';

@Injectable()
export class DeleteRecordTypeUseCase {
  constructor(private readonly service: RecordTypeService) {}

  async execute(
    id: string,
    _opts?: { actor?: { tenantId?: string | null; userId?: string } },
  ): Promise<void> {
    return this.service.delete(id);
  }
}
