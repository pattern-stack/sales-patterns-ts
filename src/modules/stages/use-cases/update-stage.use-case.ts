import { Injectable } from '@nestjs/common';
import { StageService } from '../stage.service';
import type { UpdateStageDto } from '../dto/update-stage.dto';
import type { Stage } from '../stage.entity';

@Injectable()
export class UpdateStageUseCase {
  constructor(private readonly service: StageService) {}

  async execute(id: string, dto: UpdateStageDto): Promise<Stage | null> {
    const { probability, ...rest } = dto;
    return this.service.update(id, {
      ...rest,
      probability: probability !== undefined ? String(probability) : undefined,
    });
  }
}
