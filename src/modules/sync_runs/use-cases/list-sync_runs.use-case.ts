import { Injectable } from '@nestjs/common';
import { SyncRunService } from '../sync_run.service';
import type { SyncRun } from '../sync_run.entity';

@Injectable()
export class ListSyncRunsUseCase {
  constructor(private readonly service: SyncRunService) {}

  async execute(): Promise<SyncRun[]> {
    return this.service.list();
  }
}
