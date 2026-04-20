/**
 * Re-export shim — the canonical location is now
 * `@subsystems/auth/runtime/oauth2-refresh.strategy`.
 *
 * Part of the Gate-1 auth-subsystem hoist (2026-04-20). Existing consumers
 * (`SalesforceAuthStrategy`, `HubSpotAuthStrategy`) import from here; a
 * follow-up sweep should migrate them to `@subsystems/auth` directly and
 * delete this shim.
 */
export {
  OAuth2RefreshStrategy,
  IntegrationBrokenError,
  type OAuth2RefreshStrategyOptions,
  type ParsedRefreshResponse,
  type FetchLike,
} from '@subsystems/auth';
