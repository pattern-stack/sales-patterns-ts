import { Injectable } from '@nestjs/common';
import { SyncRunItemService } from '../sync_run_item.service';

@Injectable()
export class DeleteSyncRunItemUseCase {
  constructor(private readonly service: SyncRunItemService) {}

  async execute(
    id: string,
    _opts?: { actor?: { tenantId?: string | null; userId?: string } },
  ): Promise<void> {
    return this.service.delete(id);
  }
}
