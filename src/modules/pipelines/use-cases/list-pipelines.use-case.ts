import { Injectable } from '@nestjs/common';
import { PipelineService } from '../pipeline.service';
import type { Pipeline } from '../pipeline.entity';

@Injectable()
export class ListPipelinesUseCase {
  constructor(private readonly service: PipelineService) {}

  async execute(): Promise<Pipeline[]> {
    return this.service.list();
  }
}
