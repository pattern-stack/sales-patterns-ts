import { Injectable } from '@nestjs/common';
import { PipelineService } from '../pipeline.service';
import type { Pipeline } from '../pipeline.entity';

@Injectable()
export class FindPipelineByIdUseCase {
  constructor(private readonly service: PipelineService) {}

  async execute(id: string): Promise<Pipeline | null> {
    return this.service.findById(id);
  }
}
