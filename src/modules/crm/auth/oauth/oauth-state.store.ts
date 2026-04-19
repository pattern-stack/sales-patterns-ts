/**
 * OAuth state parameter store — protects against CSRF on the callback.
 *
 * `start` flow: generate random state, stash `{ userId, createdAt }` keyed
 * on state, redirect user to SFDC. `callback` flow: look up state, reject
 * if missing/expired, single-use delete on hit.
 *
 * Interface so D6/Stack D can swap the in-memory impl for Redis in prod.
 * Same pattern as StubLoopbackFingerprintStore.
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

export interface InMemoryOAuthStateStoreOptions {
  /** TTL in ms. Entries older than this are treated as absent. Default 10min. */
  ttlMs?: number;
  now?: () => number;
}

// TODO(Stack D prod): replace with Redis-backed store for cross-process safety
export class InMemoryOAuthStateStore implements IOAuthStateStore {
  private readonly store = new Map<string, { entry: OAuthStateEntry; expiresAt: number }>();
  private readonly ttlMs: number;
  private readonly now: () => number;

  constructor(opts: InMemoryOAuthStateStoreOptions = {}) {
    this.ttlMs = opts.ttlMs ?? 10 * 60 * 1000;
    this.now = opts.now ?? (() => Date.now());
  }

  async put(state: string, entry: OAuthStateEntry): Promise<void> {
    this.store.set(state, { entry, expiresAt: this.now() + this.ttlMs });
  }

  async consume(state: string): Promise<OAuthStateEntry | null> {
    const slot = this.store.get(state);
    if (!slot) return null;
    this.store.delete(state);
    if (slot.expiresAt <= this.now()) return null;
    return slot.entry;
  }
}

export const OAUTH_STATE_STORE = Symbol.for('OAUTH_STATE_STORE');
