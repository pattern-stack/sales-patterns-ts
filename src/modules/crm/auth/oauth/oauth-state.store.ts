/**
 * Re-export shim — the canonical location is now
 * `@subsystems/auth/protocols/oauth-state-store` (interface) and
 * `@subsystems/auth/backends/oauth-state-store/in-memory` (impl).
 *
 * Part of the Gate-1 auth-subsystem hoist (2026-04-20). OAuth state is a
 * generic auth concern across providers.
 */
export {
  OAUTH_STATE_STORE,
  InMemoryOAuthStateStore,
  type IOAuthStateStore,
  type InMemoryOAuthStateStoreOptions,
  type OAuthStateEntry,
} from '@subsystems/auth';
