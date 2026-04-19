import type { SyncSubscription } from '@modules/sync_subscriptions/sync_subscription.entity';

/**
 * Provenance of a change record. Maps 1:1 to `sync_runs.action` so run logs
 * self-identify. See spec 2026-04-19-sync-engine-protocols.md §7.
 */
export type ChangeSource = 'poll' | 'cdc' | 'webhook';

/**
 * One upstream change, normalized.
 *
 * The adapter has already translated provider-specific record shape into a
 * canonical T. Custom fields flow through the `fields` bag on `record` when
 * T supports it (adapters attach it; the sink splits and routes).
 *
 * `dedupKey` — set by CDC (replay_id) and webhook (event_id) paths; absent
 * for polling. Orchestrator uses it for idempotent re-delivery when present,
 * falls back to fingerprint-comparison otherwise.
 *
 * `providerChangedFields` — CDC-only. Lets the differ skip deep-equals when
 * the provider already told us which fields moved; falls back to computed
 * diff when absent.
 *
 * `cursor` — opaque at this seam. Each strategy types it internally (poll:
 * `{ systemModstamp }`, CDC: `{ replayId }`, webhook: `{ ts }`) and the
 * orchestrator persists whatever the strategy last yielded.
 */
export interface Change<T> {
  externalId: string;
  operation: 'created' | 'updated' | 'deleted';
  record: T;
  cursor: unknown;
  source: ChangeSource;
  dedupKey?: string;
  providerChangedFields?: string[];
}

/**
 * The one port every sync adapter implements. Mode-specific concerns
 * (scheduling, rate-limiting, ack contracts, credential refresh) stay in
 * the strategy class that implements this interface — this seam is
 * deliberately minimal.
 *
 * Strategies are per-provider per-mode per-entity — one concrete class per
 * `(provider, detection-mode, canonical-entity)` tuple. See ADR-0002.
 */
export interface IChangeSource<T> {
  /** Human label for run logs — e.g. 'salesforce-poll-opportunity'. */
  readonly label: string;

  listChanges(subscription: SyncSubscription): AsyncIterable<Change<T>>;
}
