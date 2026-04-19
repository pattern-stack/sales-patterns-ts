import { Injectable } from '@nestjs/common';
import { IntegrationRepository } from '../integration.repository';
import type { Integration } from '../integration.entity';

export interface IntegrationListItem {
  id: string;
  provider: string;
  externalAccountId: string | null;
  expiresAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  providerMetadata: unknown;
}

/**
 * List a user's active integrations without leaking credential material.
 *
 * REST handlers use this for the /integrations list view. Token columns
 * are stripped from the output so neither the ciphertext nor the plaintext
 * ever reaches the wire.
 */
@Injectable()
export class ListUserIntegrationsUseCase {
  constructor(private readonly repository: IntegrationRepository) {}

  async execute(userId: string): Promise<IntegrationListItem[]> {
    const rows = await this.repository.findActiveByUser(userId);
    return rows.map(toListItem);
  }
}

function toListItem(row: Integration): IntegrationListItem {
  return {
    id: row.id,
    provider: row.provider,
    externalAccountId: row.externalAccountId,
    expiresAt: row.expiresAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    providerMetadata: row.providerMetadata,
  };
}
