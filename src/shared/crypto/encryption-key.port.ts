/**
 * Re-export shim — the canonical location is now
 * `@subsystems/auth/protocols/encryption-key`.
 *
 * Part of the Gate-1 auth-subsystem hoist (2026-04-20). Token-at-rest
 * encryption is an auth concern, not a generic crypto concern; the subsystem
 * is its proper home. Existing `@shared/crypto` imports continue to work via
 * this shim until a follow-up sweep migrates them.
 */
export { ENCRYPTION_KEY, type IEncryptionKey } from '@subsystems/auth';
