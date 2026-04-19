import { Injectable } from '@nestjs/common';
import { IntegrationService } from '../integration.service';
import type { Integration } from '../integration.entity';

@Injectable()
export class FindIntegrationByIdUseCase {
  constructor(private readonly service: IntegrationService) {}

  async execute(id: string): Promise<Integration | null> {
    return this.service.findById(id);
  }
}
