/**
 * Thrown when jsforce surfaces a session-expired condition
 * (`INVALID_SESSION_ID` or `INVALID_OAUTH_TOKEN`).
 *
 * The adapter (B3) catches this, calls `authStrategy.resolve(_, { forceRefresh: true })`,
 * and retries the operation once. Clients never refresh — token lifecycle lives
 * in the adapter + auth strategy per the Google pattern.
 */
export class SalesforceSessionExpiredError extends Error {
  readonly errorCode: string;
  constructor(errorCode = 'INVALID_SESSION_ID', message = 'Salesforce session expired') {
    super(message);
    this.name = 'SalesforceSessionExpiredError';
    this.errorCode = errorCode;
  }
}

/**
 * Thrown when SFDC returns `REQUEST_LIMIT_EXCEEDED`. Callers can backoff and
 * retry — do NOT treat this the same as session expiration.
 */
export class SalesforceRateLimitError extends Error {
  readonly errorCode = 'REQUEST_LIMIT_EXCEEDED';
  constructor(message = 'Salesforce API request limit exceeded') {
    super(message);
    this.name = 'SalesforceRateLimitError';
  }
}

/**
 * Catch-all for non-session, non-rate-limit API errors. Preserves the
 * original errorCode + cause so callers can inspect.
 */
export class SalesforceApiException extends Error {
  constructor(
    message: string,
    readonly errorCode: string | undefined,
    readonly cause?: unknown,
  ) {
    super(message);
    this.name = 'SalesforceApiException';
  }
}

const SESSION_EXPIRED_CODES = new Set(['INVALID_SESSION_ID', 'INVALID_OAUTH_TOKEN']);

/**
 * Normalize anything thrown by jsforce into a typed Salesforce error.
 *
 * jsforce throws plain `Error` objects that carry `errorCode` + `message`
 * at runtime. We inspect the code and map to our hierarchy. No jsforce
 * types leak out of the client boundary.
 */
export function wrapJsforceError(e: unknown): Error {
  const errorCode =
    typeof e === 'object' && e !== null && 'errorCode' in e
      ? (e as { errorCode?: unknown }).errorCode
      : undefined;
  const code = typeof errorCode === 'string' ? errorCode : undefined;
  const message = e instanceof Error ? e.message : String(e);

  if (code && SESSION_EXPIRED_CODES.has(code)) {
    return new SalesforceSessionExpiredError(code, message);
  }
  if (code === 'REQUEST_LIMIT_EXCEEDED') {
    return new SalesforceRateLimitError(message);
  }
  return new SalesforceApiException(message, code, e);
}
