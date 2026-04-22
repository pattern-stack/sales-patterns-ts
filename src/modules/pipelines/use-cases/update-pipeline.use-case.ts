import { Injectable } from '@nestjs/common';
import { PipelineService } from '../pipeline.service';
import type { UpdatePipelineDto } from '../dto/update-pipeline.dto';
import type { Pipeline } from '../pipeline.entity';

@Injectable()
export class UpdatePipelineUseCase {
  constructor(private readonly service: PipelineService) {}

  async execute(
    id: string,
    dto: UpdatePipelineDto,
    _opts?: { actor?: { tenantId?: string | null; userId?: string } },
  ): Promise<Pipeline | null> {
    return this.service.update(id, dto);
  }
}
