import { Injectable } from '@nestjs/common';
import { StageService } from '../stage.service';
import type { CreateStageDto } from '../dto/create-stage.dto';
import type { Stage } from '../stage.entity';

@Injectable()
export class CreateStageUseCase {
  constructor(private readonly service: StageService) {}

  async execute(dto: CreateStageDto): Promise<Stage> {
    const { probability, ...rest } = dto;
    return this.service.create({
      ...rest,
      probability: probability !== undefined ? String(probability) : undefined,
    });
  }
}
