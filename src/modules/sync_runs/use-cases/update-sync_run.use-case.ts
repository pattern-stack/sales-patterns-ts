import { Injectable } from '@nestjs/common';
import { SyncRunService } from '../sync_run.service';
import type { UpdateSyncRunDto } from '../dto/update-sync_run.dto';
import type { SyncRun } from '../sync_run.entity';

@Injectable()
export class UpdateSyncRunUseCase {
  constructor(private readonly service: SyncRunService) {}

  async execute(
    id: string,
    dto: UpdateSyncRunDto,
    _opts?: { actor?: { tenantId?: string | null; userId?: string } },
  ): Promise<SyncRun | null> {
    return this.service.update(id, dto);
  }
}
