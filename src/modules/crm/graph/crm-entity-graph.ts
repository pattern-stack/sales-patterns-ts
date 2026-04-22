import type { CrmAssociationType, CrmEntityType } from '@integrations/ports/crm-types';

/**
 * Domain-owned entity relationship graph (ADR-3).
 *
 * We define the relationships; adapters map provider objects into them.
 * The sync use case topologically sorts `edges` so parents resolve before
 * dependents. Associations sync as a post-pass after all entities.
 *
 * Account → Account self-edge models the parent-account hierarchy (ADR-5).
 */
export interface CrmGraphEdge {
  from: CrmEntityType;
  to: CrmEntityType;
  /** Canonical field name on the `to` entity holding the `from` entity's externalId. */
  fk: string;
}

export interface CrmEntityGraph {
  entities: readonly CrmEntityType[];
  edges: readonly CrmGraphEdge[];
  associations: readonly CrmAssociationType[];
}

export const CRM_ENTITY_GRAPH: CrmEntityGraph = {
  entities: ['account', 'contact', 'opportunity'],
  edges: [
    { from: 'account', to: 'contact', fk: 'accountExternalId' },
    { from: 'account', to: 'opportunity', fk: 'accountExternalId' },
    { from: 'account', to: 'account', fk: 'parentAccountExternalId' },
  ],
  associations: ['opportunity_contact'],
};

/**
 * Per-integration mapping from provider object names to canonical entities (ADR-4).
 *
 * Defaults cover 95% of orgs; the custom-object case (e.g., `UseCase__c` as
 * Opportunity) is handled by storing an overridden mapping on the integration
 * record at onboarding.
 */
export interface CrmObjectMapping {
  opportunity: string;
  account: string;
  contact: string;
}
