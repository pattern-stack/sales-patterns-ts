import { Injectable } from '@nestjs/common';
import { SyncRunItemService } from '../sync_run_item.service';
import type { UpdateSyncRunItemDto } from '../dto/update-sync_run_item.dto';
import type { SyncRunItem } from '../sync_run_item.entity';

@Injectable()
export class UpdateSyncRunItemUseCase {
  constructor(private readonly service: SyncRunItemService) {}

  async execute(
    id: string,
    dto: UpdateSyncRunItemDto,
    _opts?: { actor?: { tenantId?: string | null; userId?: string } },
  ): Promise<SyncRunItem | null> {
    return this.service.update(id, dto);
  }
}
