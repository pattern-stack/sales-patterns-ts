import { Injectable } from '@nestjs/common';
import { StageService } from '../stage.service';
import type { Stage } from '../stage.entity';

@Injectable()
export class FindStageByIdUseCase {
  constructor(private readonly service: StageService) {}

  async execute(id: string): Promise<Stage | null> {
    return this.service.findById(id);
  }
}
