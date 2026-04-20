/**
 * Re-export shim — the canonical location is now
 * `@subsystems/auth/runtime/with-auth-retry`.
 *
 * Part of the Gate-1 auth-subsystem hoist (2026-04-20). The helper is generic
 * across providers; subsystem is its proper home.
 */
export { withAuthRetry } from '@subsystems/auth';
