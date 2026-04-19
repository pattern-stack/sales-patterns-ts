import { Injectable, NotFoundException } from '@nestjs/common';
import { IntegrationService } from '../integration.service';
import type { Integration } from '../integration.entity';

@Injectable()
export class FindIntegrationByIdUseCase {
  constructor(private readonly service: IntegrationService) {}

  async execute(id: string): Promise<Integration> {
    const entity = await this.service.findById(id);
    if (entity === null || entity === undefined) {
      throw new NotFoundException(`Integration not found: ${id}`);
    }
    return entity;
  }
}
