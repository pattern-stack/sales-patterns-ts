import { Injectable } from '@nestjs/common';
import { IntegrationService } from '../integration.service';
import type { Integration } from '../integration.entity';

@Injectable()
export class ListIntegrationsUseCase {
  constructor(private readonly service: IntegrationService) {}

  async execute(): Promise<Integration[]> {
    return this.service.list();
  }
}
