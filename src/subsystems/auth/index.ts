/**
 * Auth subsystem — barrel export.
 *
 * Gate-1 slice (2026-04-20): the subsystem directory is established with
 * canonical content, but the original file locations in
 * `src/modules/crm/auth/` and `src/shared/crypto/` remain as re-export
 * shims so existing imports across the codebase don't need to change
 * atomically. Follow-up: sweep imports to `@subsystems/auth` and delete
 * the shims.
 *
 * Upstream target: `@pattern-stack/codegen` `runtime/subsystems/auth/`.
 * See `docs/gate-1-auth-extraction-findings.md`.
 */

// Protocols
export type {
  IAuthStrategy,
  AuthResolveOptions,
  CrmCredentials,
} from './protocols/auth-strategy';
export type { IEncryptionKey } from './protocols/encryption-key';
export { ENCRYPTION_KEY } from './protocols/encryption-key';
export type {
  IOAuthStateStore,
  OAuthStateEntry,
} from './protocols/oauth-state-store';
export { OAUTH_STATE_STORE } from './protocols/oauth-state-store';

// Runtime
export {
  OAuth2RefreshStrategy,
  type OAuth2RefreshStrategyOptions,
  type ParsedRefreshResponse,
  type FetchLike,
} from './runtime/oauth2-refresh.strategy';
export { IntegrationBrokenError } from './runtime/integration-broken.error';
export { withAuthRetry } from './runtime/with-auth-retry';

// Backends
export {
  EnvEncryptionKey,
  type EnvEncryptionKeyOptions,
} from './backends/encryption-key/env';
export {
  InMemoryOAuthStateStore,
  type InMemoryOAuthStateStoreOptions,
} from './backends/oauth-state-store/in-memory';
