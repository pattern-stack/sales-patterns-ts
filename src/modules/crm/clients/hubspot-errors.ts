import { HubSpotApiError } from './hubspot-rest.client';

/**
 * HubSpot returns 401 for expired access tokens (no separate error-code
 * distinction like SFDC's INVALID_SESSION_ID vs INVALID_OAUTH_TOKEN). The
 * adapter throws this so the sync use case's retry-on-session-expired
 * can refresh + retry once, same as it does for SFDC.
 */
export class HubSpotSessionExpiredError extends Error {
  readonly isRetryable = true;
  constructor(readonly body: unknown) {
    super('HubSpot access token expired or invalid');
    this.name = 'HubSpotSessionExpiredError';
  }
}

/**
 * HubSpot returns 429 on rate-limit exceeded; Search API caps at 4 req/s.
 * `retryAfter` is pulled from the response body when present (falls back
 * to null; caller should implement its own backoff).
 */
export class HubSpotRateLimitError extends Error {
  readonly isRetryable = true;
  constructor(readonly retryAfter: number | null, readonly body: unknown) {
    super(
      `HubSpot rate limit exceeded${retryAfter != null ? ` (retry after ${retryAfter}s)` : ''}`,
    );
    this.name = 'HubSpotRateLimitError';
  }
}

/** Generic HubSpot error (non-401, non-429) from the API. */
export class HubSpotApiException extends Error {
  readonly isRetryable = false;
  constructor(readonly status: number, readonly body: unknown) {
    super(`HubSpot API error: ${status}`);
    this.name = 'HubSpotApiException';
  }
}

/**
 * Map a thrown `HubSpotApiError` into a typed error the caller can branch
 * on. Non-HubSpotApiError exceptions pass through unchanged (they're not
 * from the API layer — network errors, type errors, etc.).
 */
export function wrapHubSpotError(err: unknown): Error {
  if (!(err instanceof HubSpotApiError)) {
    return err instanceof Error ? err : new Error(String(err));
  }
  if (err.status === 401) {
    return new HubSpotSessionExpiredError(err.body);
  }
  if (err.status === 429) {
    // Body shape: `{ errors?: [{ message }], policyName?, retryAfter? }` in
    // some responses; fall back to null when not supplied.
    const body = err.body as { retryAfter?: number } | null;
    return new HubSpotRateLimitError(body?.retryAfter ?? null, err.body);
  }
  return new HubSpotApiException(err.status, err.body);
}
