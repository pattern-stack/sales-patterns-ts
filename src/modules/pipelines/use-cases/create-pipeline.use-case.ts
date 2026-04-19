import { Injectable } from '@nestjs/common';
import { PipelineService } from '../pipeline.service';
import type { CreatePipelineDto } from '../dto/create-pipeline.dto';
import type { Pipeline } from '../pipeline.entity';

@Injectable()
export class CreatePipelineUseCase {
  constructor(private readonly service: PipelineService) {}

  async execute(dto: CreatePipelineDto): Promise<Pipeline> {
    return this.service.create(dto);
  }
}
