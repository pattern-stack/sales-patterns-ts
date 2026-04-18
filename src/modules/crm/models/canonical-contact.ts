/**
 * Canonical contact model (ADR-1, ADR-8).
 */
export interface CanonicalContact {
  readonly type: 'contact';
  externalId: string;
  lastModifiedAt: Date;
  fields: Record<string, unknown>;
  providerMetadata: Record<string, unknown>;

  firstName: string | null;
  lastName: string;
  email: string | null;
  accountExternalId: string | null;
}
