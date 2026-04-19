import { Global, Module } from '@nestjs/common';
import { ENCRYPTION_KEY } from './encryption-key.port';
import { EnvEncryptionKey } from './env-encryption-key';

/**
 * CryptoModule — global provider for the active IEncryptionKey impl.
 *
 * Env-backed AES-GCM today (D2). KMS / HSM impls slot in via the same
 * DI token without touching consumers. Global so IntegrationService
 * (D3/D4) can inject without importing CryptoModule everywhere.
 */
@Global()
@Module({
  providers: [
    {
      provide: ENCRYPTION_KEY,
      useFactory: () => new EnvEncryptionKey(),
    },
  ],
  exports: [ENCRYPTION_KEY],
})
export class CryptoModule {}
