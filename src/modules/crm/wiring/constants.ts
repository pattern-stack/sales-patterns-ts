/** DI token for the shared CRM port registry (Map<AdapterDomain, ICrmPort>). */
export const CRM_PORT_REGISTRY = Symbol.for('CRM_PORT_REGISTRY');

/** DI token for the CRM_SYNC_V2 feature flag (boolean). */
export const CRM_SYNC_V2_FLAG = Symbol.for('CRM_SYNC_V2_FLAG');

/** DI token for the shared SyncSubscription store. */
export const SYNC_SUBSCRIPTION_STORE = Symbol.for('SYNC_SUBSCRIPTION_STORE');

/** DI token for the shared loopback fingerprint store. */
export const LOOPBACK_FINGERPRINT_STORE = Symbol.for('LOOPBACK_FINGERPRINT_STORE');

/** DI token for the auth strategy. */
export const CRM_AUTH_STRATEGY = Symbol.for('CRM_AUTH_STRATEGY');

/**
 * DI token for the per-provider auth strategy registry
 * (Map<CrmAdapterDomain, IAuthStrategy>). Sibling of CRM_PORT_REGISTRY;
 * consumed by CrmSyncFactory to pick the right (adapter, authStrategy)
 * pair at dispatch time.
 */
export const CRM_AUTH_STRATEGY_REGISTRY = Symbol.for('CRM_AUTH_STRATEGY_REGISTRY');

/** DI token for the transaction runner consumed by the sync use case. */
export const CRM_TX_RUNNER = Symbol.for('CRM_TX_RUNNER');
