/**
 * Hand-extended generated service.
 *
 * Adds `findByUserAndProviderDecrypted` — the one place that returns
 * plaintext tokens, consumed by the auth strategy. The generated REST
 * controller never calls this method; it's internal-only. Generated
 * read endpoints return the encrypted `access_token` / `refresh_token`
 * ciphertext strings as-is, which is safe (ciphertext at rest + in
 * transit means leaking the row doesn't leak credentials).
 *
 * Preserved across regenerations — do not `codegen entity new` over this
 * file without carrying forward the decryption helper.
 */
import { Injectable, Inject, Optional } from '@nestjs/common';
import { WithAnalytics } from '@shared/base-classes/with-analytics';
import { EVENT_BUS } from '@shared/constants/tokens';
import { BaseService } from '@shared/base-classes/base-service';
import { ENCRYPTION_KEY, type IEncryptionKey } from '@shared/crypto';
import { IntegrationRepository } from './integration.repository';
import type { Integration } from './integration.entity';

export interface DecryptedIntegration extends Omit<Integration, 'accessToken' | 'refreshToken'> {
  accessToken: string;
  refreshToken: string | null;
}

@Injectable()
export class IntegrationService extends WithAnalytics(
  BaseService<IntegrationRepository, Integration>,
) {
  protected override readonly entityName = 'integration';

  @Optional() @Inject(EVENT_BUS)
  protected override eventBus: any = undefined;

  constructor(
    protected readonly repository: IntegrationRepository,
    @Inject(ENCRYPTION_KEY) private readonly encryptionKey: IEncryptionKey,
  ) {
    super(repository);
  }

  /**
   * Fetch the active integration for (userId, provider) with tokens decrypted.
   * Internal-only — the auth strategy consumes this. Never return from REST.
   */
  async findByUserAndProviderDecrypted(
    userId: string,
    provider: 'salesforce-crm' | 'hubspot-crm',
  ): Promise<DecryptedIntegration | null> {
    const row = await this.repository.findByUserIdAndProvider(userId, provider);
    if (!row) return null;
    const accessToken = await this.encryptionKey.decrypt(row.accessToken);
    const refreshToken = row.refreshToken
      ? await this.encryptionKey.decrypt(row.refreshToken)
      : null;
    return { ...row, accessToken, refreshToken };
  }

  /**
   * Fetch by id with tokens decrypted. Sister of
   * findByUserAndProviderDecrypted — auth strategy calls this path because
   * IAuthStrategy.resolve takes integrationId.
   */
  async findByIdDecrypted(
    integrationId: string,
  ): Promise<DecryptedIntegration | null> {
    const row = await this.repository.findById(integrationId);
    if (!row) return null;
    const accessToken = await this.encryptionKey.decrypt(row.accessToken);
    const refreshToken = row.refreshToken
      ? await this.encryptionKey.decrypt(row.refreshToken)
      : null;
    return { ...row, accessToken, refreshToken };
  }

  /** Encrypt a token for storage. Use cases call this before persisting. */
  async encryptToken(plaintext: string): Promise<string> {
    return this.encryptionKey.encrypt(plaintext);
  }

  // Inherited from BaseService:
  //   findById, findByIds, list, count, exists, create, update, delete
}
