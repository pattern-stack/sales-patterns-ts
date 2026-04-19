/**
 * Subscription-addressed cursor persistence.
 *
 * Replaces the coarse `(integrationId, entityType)` keying of the legacy
 * `ISyncSubscriptionStore`. Here the subscription row IS the cursor owner —
 * addressable by id, scoped by `(integration, adapter, domain, external_ref)`
 * at the subscription level.
 *
 * Cursor shape is opaque at this seam; strategies type it internally.
 */
export interface ICursorStore {
  get(subscriptionId: string): Promise<unknown | null>;
  put(subscriptionId: string, cursor: unknown): Promise<void>;
}
