/**
 * Port-level contract types — discriminators and input/output shapes used in
 * ICrmPort method signatures. Canonical model types live in
 * `src/integrations/canonical/crm/`.
 */

/**
 * Canonical CRM entity types (ADR-1).
 *
 * The three universal CRM primitives every provider maps into. Junction
 * tables (associations) and reference data (pipelines, stages, record
 * types, picklists) are modelled separately.
 */
export type CrmEntityType = 'opportunity' | 'account' | 'contact';

/**
 * Canonical association types (ADR-6).
 *
 * Junction tables that carry user-driven metadata on the relationship
 * itself (role, isPrimary, engagement level, temporal bounds). Synced as
 * a post-pass after all entities resolve.
 */
export type CrmAssociationType = 'opportunity_contact';

/**
 * Compound cursor for multi-entity sync (ADR-12).
 *
 * One cursor value per entity type + per association type. Adapters update
 * the slice they just synced; the sync use case persists the whole bag via
 * the SyncSubscription record.
 */
export interface CrmSyncCursor {
  opportunity?: string;
  account?: string;
  contact?: string;
  opportunity_contact?: string;
}
