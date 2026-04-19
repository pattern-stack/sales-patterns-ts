import { Injectable } from '@nestjs/common';
import { IntegrationService } from '../integration.service';
import type { Integration } from '../integration.entity';

export interface RefreshIntegrationInput {
  integrationId: string;
  accessToken: string;
  refreshToken?: string | null;
  expiresAt?: Date | null;
}

/**
 * Update an integration's tokens after a provider OAuth refresh round-trip.
 * The auth strategy calls this when the CRM returns 401 INVALID_SESSION_ID
 * and the refresh exchange succeeds.
 *
 * Encrypts new tokens before persisting. If `refreshToken` is omitted the
 * existing ciphertext is preserved (SFDC returns a new refresh token only
 * sometimes; preserve-on-absent avoids losing long-lived credentials).
 */
@Injectable()
export class RefreshIntegrationUseCase {
  constructor(private readonly service: IntegrationService) {}

  async execute(input: RefreshIntegrationInput): Promise<Integration> {
    const encryptedAccess = await this.service.encryptToken(input.accessToken);
    const patch: Partial<Integration> = {
      accessToken: encryptedAccess,
      expiresAt: input.expiresAt ?? null,
    };
    if (input.refreshToken !== undefined && input.refreshToken !== null) {
      patch.refreshToken = await this.service.encryptToken(input.refreshToken);
    }
    return this.service.update(input.integrationId, patch);
  }
}
