import { Injectable } from '@nestjs/common';
import { SyncRunItemService } from '../sync_run_item.service';
import type { CreateSyncRunItemDto } from '../dto/create-sync_run_item.dto';
import type { SyncRunItem } from '../sync_run_item.entity';

@Injectable()
export class CreateSyncRunItemUseCase {
  constructor(private readonly service: SyncRunItemService) {}

  async execute(dto: CreateSyncRunItemDto): Promise<SyncRunItem> {
    return this.service.create(dto);
  }
}
