import { Injectable } from '@nestjs/common';
import { IntegrationService } from '../integration.service';
import type { Integration } from '../integration.entity';

export interface ConnectIntegrationInput {
  userId: string;
  provider: 'salesforce-crm' | 'hubspot-crm';
  externalAccountId?: string;
  accessToken: string;
  refreshToken?: string | null;
  expiresAt?: Date | null;
  providerMetadata?: Record<string, unknown>;
}

/**
 * Record a new CRM/external connection.
 *
 * Encrypts access + refresh tokens via IntegrationService.encryptToken before
 * calling service.create. If a prior (soft-deleted) integration exists for
 * the same (user, provider), a fresh row is created — the soft-deleted one
 * is preserved for audit. Callers that want to reconnect an active row should
 * call DisconnectIntegrationUseCase first.
 *
 * Returns the persisted row with tokens still encrypted — the REST path
 * should never see plaintext. Downstream consumers that need decryption
 * go through IntegrationService.findByUserAndProviderDecrypted.
 */
@Injectable()
export class ConnectIntegrationUseCase {
  constructor(private readonly service: IntegrationService) {}

  async execute(input: ConnectIntegrationInput): Promise<Integration> {
    const encryptedAccess = await this.service.encryptToken(input.accessToken);
    const encryptedRefresh = input.refreshToken
      ? await this.service.encryptToken(input.refreshToken)
      : null;
    return this.service.create({
      userId: input.userId,
      provider: input.provider,
      externalAccountId: input.externalAccountId ?? null,
      accessToken: encryptedAccess,
      refreshToken: encryptedRefresh,
      expiresAt: input.expiresAt ?? null,
      providerMetadata: input.providerMetadata ?? {},
    });
  }
}
