import { Injectable } from '@nestjs/common';
import { IntegrationService } from '../integration.service';

@Injectable()
export class DeleteIntegrationUseCase {
  constructor(private readonly service: IntegrationService) {}

  async execute(
    id: string,
    _opts?: { actor?: { tenantId?: string | null; userId?: string } },
  ): Promise<void> {
    return this.service.delete(id);
  }
}
