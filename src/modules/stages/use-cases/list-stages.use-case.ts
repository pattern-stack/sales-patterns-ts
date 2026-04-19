import { Injectable } from '@nestjs/common';
import { StageService } from '../stage.service';
import type { Stage } from '../stage.entity';

@Injectable()
export class ListStagesUseCase {
  constructor(private readonly service: StageService) {}

  async execute(): Promise<Stage[]> {
    return this.service.list();
  }
}
