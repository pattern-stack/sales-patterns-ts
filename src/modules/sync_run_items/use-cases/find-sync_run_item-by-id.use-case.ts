import { Injectable, NotFoundException } from '@nestjs/common';
import { SyncRunItemService } from '../sync_run_item.service';
import type { SyncRunItem } from '../sync_run_item.entity';

@Injectable()
export class FindSyncRunItemByIdUseCase {
  constructor(private readonly service: SyncRunItemService) {}

  async execute(id: string): Promise<SyncRunItem> {
    const entity = await this.service.findById(id);
    if (entity === null || entity === undefined) {
      throw new NotFoundException(`SyncRunItem not found: ${id}`);
    }
    return entity;
  }
}
