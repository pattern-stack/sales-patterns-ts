import { Injectable } from '@nestjs/common';
import { StageService } from '../stage.service';
import type { UpdateStageDto } from '../dto/update-stage.dto';
import type { Stage } from '../stage.entity';

@Injectable()
export class UpdateStageUseCase {
  constructor(private readonly service: StageService) {}

  async execute(
    id: string,
    dto: UpdateStageDto,
    _opts?: { actor?: { tenantId?: string | null; userId?: string } },
  ): Promise<Stage | null> {
    return this.service.update(id, dto);
  }
}
