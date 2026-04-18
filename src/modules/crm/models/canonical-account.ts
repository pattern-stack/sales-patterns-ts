/**
 * Canonical account model (ADR-1, ADR-5, ADR-8).
 *
 * Self-referencing `parentAccountExternalId` supports unlimited-depth
 * hierarchies. Orgs decide what levels mean; deals can attach at any level.
 */
export interface CanonicalAccount {
  readonly type: 'account';
  externalId: string;
  lastModifiedAt: Date;
  fields: Record<string, unknown>;
  providerMetadata: Record<string, unknown>;

  name: string;
  website: string | null;
  parentAccountExternalId: string | null;
}
