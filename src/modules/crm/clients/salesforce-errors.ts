import type { SalesforceApiError } from './salesforce-types';

/**
 * Thrown when the REST/Bulk API returns 401 with INVALID_SESSION_ID.
 *
 * The adapter (B3) catches this and triggers a token refresh via the auth
 * strategy. Clients never refresh — per Google pattern, token lifecycle is
 * an upstream concern.
 */
export class SalesforceSessionExpiredError extends Error {
  readonly errorCode = 'INVALID_SESSION_ID';
  constructor(message = 'Salesforce session expired') {
    super(message);
    this.name = 'SalesforceSessionExpiredError';
  }
}

/**
 * Wraps any non-session REST/Bulk API error response.
 *
 * Preserves the SFDC error array + HTTP status so callers can distinguish
 * validation errors (400), not-found (404), rate limits (429), and server
 * errors (5xx). Use `status` for retry decisions, `errors` for user-facing
 * detail.
 */
export class SalesforceApiException extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly errors: SalesforceApiError[] = [],
  ) {
    super(message);
    this.name = 'SalesforceApiException';
  }

  get primaryErrorCode(): string | undefined {
    return this.errors[0]?.errorCode;
  }
}
