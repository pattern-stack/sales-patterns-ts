import { Injectable } from '@nestjs/common';
import { SyncRunService } from '../sync_run.service';
import type { CreateSyncRunDto } from '../dto/create-sync_run.dto';
import type { SyncRun } from '../sync_run.entity';

@Injectable()
export class CreateSyncRunUseCase {
  constructor(private readonly service: SyncRunService) {}

  async execute(
    dto: CreateSyncRunDto,
    _opts?: { actor?: { tenantId?: string | null; userId?: string } },
  ): Promise<SyncRun> {
    return this.service.create(dto);
  }
}
