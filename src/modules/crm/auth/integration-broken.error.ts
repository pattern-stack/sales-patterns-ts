/**
 * Re-export shim — the canonical location is now
 * `@subsystems/auth/runtime/integration-broken.error`.
 *
 * Kept to avoid touching 20+ import sites in one pass. Safe to inline-rewrite
 * imports on a follow-up sweep and delete this shim.
 */
export { IntegrationBrokenError } from '@subsystems/auth';
