import { Injectable } from '@nestjs/common';
import { PipelineService } from '../pipeline.service';

@Injectable()
export class DeletePipelineUseCase {
  constructor(private readonly service: PipelineService) {}

  async execute(id: string): Promise<void> {
    return this.service.delete(id);
  }
}
