import type { CrmAssociationType } from '@integrations/ports/crm-types';

/**
 * Canonical association record (ADR-6, ADR-11).
 *
 * Junctions sync as a post-pass after all entities exist (both sides of the
 * FK must resolve). `metadata` carries user-driven fields on the relationship
 * (role, isPrimary, engagement level, etc.). Temporal bounds live on the
 * junction table row, not the canonical shape — the sync use case materializes
 * valid_from/valid_to from provider signals.
 */
export interface CanonicalAssociation {
  readonly type: CrmAssociationType;
  externalId: string | null;
  sourceExternalId: string;
  targetExternalId: string;
  metadata: Record<string, unknown>;
}
