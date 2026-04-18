/**
 * Canonical opportunity model (ADR-1, ADR-8).
 *
 * Adapters project provider records into this shape. The `fields` bag holds
 * every provider-keyed field (core + custom). A use case splits the bag:
 * core fields route to table columns via OpportunityService; the rest route
 * to FieldValueService as EAV rows, both inside one db.transaction.
 */
export interface CanonicalOpportunity {
  readonly type: 'opportunity';
  externalId: string;
  lastModifiedAt: Date;
  fields: Record<string, unknown>;
  providerMetadata: Record<string, unknown>;

  name: string;
  stage: string | null;
  amount: number | null;
  closeDate: Date | null;
  isClosed: boolean;
  isWon: boolean;
  ownerExternalId: string | null;
  accountExternalId: string | null;
  recordTypeExternalId: string | null;
}
