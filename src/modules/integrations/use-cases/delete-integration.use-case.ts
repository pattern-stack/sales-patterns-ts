import { Injectable } from '@nestjs/common';
import { IntegrationService } from '../integration.service';

@Injectable()
export class DeleteIntegrationUseCase {
  constructor(private readonly service: IntegrationService) {}

  async execute(id: string): Promise<void> {
    return this.service.delete(id);
  }
}
