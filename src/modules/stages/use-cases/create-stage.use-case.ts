import { Injectable } from '@nestjs/common';
import { StageService } from '../stage.service';
import type { CreateStageDto } from '../dto/create-stage.dto';
import type { Stage } from '../stage.entity';

@Injectable()
export class CreateStageUseCase {
  constructor(private readonly service: StageService) {}

  async execute(
    dto: CreateStageDto,
    _opts?: { actor?: { tenantId?: string | null; userId?: string } },
  ): Promise<Stage> {
    return this.service.create(dto);
  }
}
