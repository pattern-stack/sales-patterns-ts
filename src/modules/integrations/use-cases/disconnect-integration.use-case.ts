import { Injectable } from '@nestjs/common';
import { IntegrationService } from '../integration.service';

/**
 * Soft-delete an integration row. The service's base delete() sets
 * deleted_at; subsequent syncs skip this row. Raw access/refresh tokens
 * remain ciphertext-at-rest for audit.
 */
@Injectable()
export class DisconnectIntegrationUseCase {
  constructor(private readonly service: IntegrationService) {}

  async execute(integrationId: string): Promise<void> {
    await this.service.delete(integrationId);
  }
}
