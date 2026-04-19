import { Injectable } from '@nestjs/common';
import { SyncRunItemService } from '../sync_run_item.service';
import type { SyncRunItem } from '../sync_run_item.entity';

@Injectable()
export class ListSyncRunItemsUseCase {
  constructor(private readonly service: SyncRunItemService) {}

  async execute(): Promise<SyncRunItem[]> {
    return this.service.list();
  }
}
