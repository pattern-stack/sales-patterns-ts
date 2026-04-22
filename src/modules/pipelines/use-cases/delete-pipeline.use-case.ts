import { Injectable } from '@nestjs/common';
import { PipelineService } from '../pipeline.service';

@Injectable()
export class DeletePipelineUseCase {
  constructor(private readonly service: PipelineService) {}

  async execute(
    id: string,
    _opts?: { actor?: { tenantId?: string | null; userId?: string } },
  ): Promise<void> {
    return this.service.delete(id);
  }
}
