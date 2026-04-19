import { Injectable } from '@nestjs/common';
import { SyncRunService } from '../sync_run.service';

@Injectable()
export class DeleteSyncRunUseCase {
  constructor(private readonly service: SyncRunService) {}

  async execute(id: string): Promise<void> {
    return this.service.delete(id);
  }
}
