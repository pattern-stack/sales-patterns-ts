/**
 * OAuth state parameter store — CSRF protection for the OAuth2 authorize-code
 * callback. Generic across providers.
 *
 * Hoisted from `src/modules/crm/auth/oauth/oauth-state.store.ts` (interface
 * only). Concrete backends live under `../backends/oauth-state-store/`.
 */
export interface OAuthStateEntry {
  userId: string;
  createdAt: Date;
}

export interface IOAuthStateStore {
  put(state: string, entry: OAuthStateEntry): Promise<void>;
  /** Single-use consume: returns entry if present + valid, deletes it. */
  consume(state: string): Promise<OAuthStateEntry | null>;
}

export const OAUTH_STATE_STORE = Symbol.for('OAUTH_STATE_STORE');
