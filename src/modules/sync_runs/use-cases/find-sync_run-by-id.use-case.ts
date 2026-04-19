import { Injectable, NotFoundException } from '@nestjs/common';
import { SyncRunService } from '../sync_run.service';
import type { SyncRun } from '../sync_run.entity';

@Injectable()
export class FindSyncRunByIdUseCase {
  constructor(private readonly service: SyncRunService) {}

  async execute(id: string): Promise<SyncRun> {
    const entity = await this.service.findById(id);
    if (entity === null || entity === undefined) {
      throw new NotFoundException(`SyncRun not found: ${id}`);
    }
    return entity;
  }
}
