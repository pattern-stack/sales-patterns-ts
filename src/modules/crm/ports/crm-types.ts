/**
 * Canonical CRM entity types (ADR-1).
 *
 * The three universal CRM primitives every provider maps into.
 * Junction tables (associations) and reference data (pipelines, stages,
 * record types, picklists) are modelled separately.
 */
export type CrmEntityType = 'opportunity' | 'account' | 'contact';

/**
 * Canonical association types (ADR-6).
 *
 * Junction tables that carry user-driven metadata on the relationship
 * itself (role, isPrimary, engagement level, temporal bounds). Synced
 * as a post-pass after all entities resolve.
 */
export type CrmAssociationType = 'opportunity_contact';

/**
 * Canonical stage states (ADR-2).
 *
 * Universal pipeline progression every sales process maps into. Preserved
 * alongside the provider's exact stage name — many-to-one mapping.
 */
export const CanonicalStageState = {
  Qualifying: 'qualifying',
  Developing: 'developing',
  Proposing: 'proposing',
  Negotiating: 'negotiating',
  ClosedWon: 'closed_won',
  ClosedLost: 'closed_lost',
} as const;

export type CanonicalStageState =
  (typeof CanonicalStageState)[keyof typeof CanonicalStageState];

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
