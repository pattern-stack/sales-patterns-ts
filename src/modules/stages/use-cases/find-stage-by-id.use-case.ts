import { Injectable, NotFoundException } from '@nestjs/common';
import { StageService } from '../stage.service';
import type { Stage } from '../stage.entity';

@Injectable()
export class FindStageByIdUseCase {
  constructor(private readonly service: StageService) {}

  async execute(id: string): Promise<Stage> {
    const entity = await this.service.findById(id);
    if (entity === null || entity === undefined) {
      throw new NotFoundException(`Stage not found: ${id}`);
    }
    return entity;
  }
}
