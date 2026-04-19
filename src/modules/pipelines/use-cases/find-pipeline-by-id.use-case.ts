import { Injectable, NotFoundException } from '@nestjs/common';
import { PipelineService } from '../pipeline.service';
import type { Pipeline } from '../pipeline.entity';

@Injectable()
export class FindPipelineByIdUseCase {
  constructor(private readonly service: PipelineService) {}

  async execute(id: string): Promise<Pipeline> {
    const entity = await this.service.findById(id);
    if (entity === null || entity === undefined) {
      throw new NotFoundException(`Pipeline not found: ${id}`);
    }
    return entity;
  }
}
