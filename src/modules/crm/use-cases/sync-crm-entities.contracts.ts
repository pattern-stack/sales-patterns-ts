import type {
  CanonicalAccount,
  CanonicalAssociation,
  CanonicalContact,
  CanonicalOpportunity,
} from '@integrations/canonical/crm';
import type { CrmEntityType } from '@integrations/ports/crm-types';

/**
 * Port shapes consumed by SyncCrmEntitiesUseCase.
 *
 * These are minimal interfaces that B7 wires to real domain services
 * (OpportunityService, ContactService, AccountService, FieldValueService).
 * The sync use case doesn't talk to Drizzle directly; it composes these
 * writers in a transaction managed by an injected transaction runner.
 *
 * Keeping them as narrow ports here (not using the generated services
 * directly) lets B4 be fully testable without NestJS DI and keeps the
 * use-case portable if the service shapes evolve.
 */

/**
 * Existing-row shapes for diffable column comparison.
 * Subset of the entity's full row — only columns the sink actually writes.
 * Returned by `findByUserIdAndExternalId` so the use case can decide
 * whether `update()` is worth issuing (idempotency at the use-case layer
 * per ADR-13 revised — cross-domain composition decides "did anything
 * actually change in this aggregate's full surface").
 */
export interface OpportunityExistingRow {
  id: string;
  name: string;
  stageName: string | null;
  amount: string | null;
  closeDate: Date | null;
  isClosed: boolean;
  isWon: boolean;
  ownerExternalId: string | null;
  accountId: string | null;
}

export interface AccountExistingRow {
  id: string;
  name: string;
  website: string | null;
  parentAccountId: string | null;
}

export interface ContactExistingRow {
  id: string;
  firstName: string | null;
  lastName: string;
  email: string | null;
  accountId: string | null;
}

export interface OpportunitySyncPort {
  findByUserIdAndExternalId(
    userId: string,
    externalId: string,
  ): Promise<OpportunityExistingRow | null>;
  create(input: OpportunityWriteInput): Promise<{ id: string; externalId: string | null }>;
  update(
    id: string,
    input: Partial<OpportunityWriteInput>,
  ): Promise<{ id: string }>;
}

export interface AccountSyncPort {
  findByUserIdAndExternalId(
    userId: string,
    externalId: string,
  ): Promise<AccountExistingRow | null>;
  create(input: AccountWriteInput): Promise<{ id: string; externalId: string | null }>;
  update(
    id: string,
    input: Partial<AccountWriteInput>,
  ): Promise<{ id: string }>;
}

export interface ContactSyncPort {
  findByUserIdAndExternalId(
    userId: string,
    externalId: string,
  ): Promise<ContactExistingRow | null>;
  create(input: ContactWriteInput): Promise<{ id: string; externalId: string | null }>;
  update(
    id: string,
    input: Partial<ContactWriteInput>,
  ): Promise<{ id: string }>;
}

export interface FieldValueSyncPort {
  /**
   * Upsert the EAV rows for a (userId, entityType, entityId) tuple from a
   * fields bag. Returns true iff at least one cell would actually change vs
   * current state — when false, no write happened and downstream emission
   * should treat the entity as unchanged in the EAV plane.
   */
  upsertFieldsForEntity(
    userId: string,
    entityType: CrmEntityType,
    entityId: string,
    fields: Record<string, unknown>,
  ): Promise<boolean>;
}

export interface OpportunityContactAssociationSyncPort {
  upsert(input: {
    userId: string;
    opportunityExternalId: string;
    contactExternalId: string;
    role: string | null;
    isPrimary: boolean;
    externalId: string | null;
  }): Promise<void>;
}

export interface TransactionRunner {
  run<T>(op: () => Promise<T>): Promise<T>;
}

// ── Write-input shapes (canonical → entity columns) ──────────────

export interface OpportunityWriteInput {
  userId: string;
  externalId: string;
  provider: string;
  providerMetadata: Record<string, unknown>;
  name: string;
  stageName: string | null;
  amount: number | null;
  closeDate: Date | null;
  isClosed: boolean;
  isWon: boolean;
  ownerExternalId: string | null;
  accountId: string | null;
  /**
   * Provider pipeline id this opportunity's stage lives in. Sinks use this
   * to resolve (pipelineExternalId, stageName) → stages.id. SFDC stamps
   * 'default'; HubSpot stamps the real pipeline id.
   */
  pipelineExternalId: string | null;
}

export interface AccountWriteInput {
  userId: string;
  externalId: string;
  provider: string;
  providerMetadata: Record<string, unknown>;
  name: string;
  website: string | null;
  parentAccountId: string | null;
}

export interface ContactWriteInput {
  userId: string;
  externalId: string;
  provider: string;
  providerMetadata: Record<string, unknown>;
  firstName: string | null;
  lastName: string;
  email: string | null;
  accountId: string | null;
}

// ── Translation helpers ──────────────────────────────────────────

export function canonicalToOpportunityWrite(
  userId: string,
  provider: string,
  record: CanonicalOpportunity,
  accountIdLookup: (externalId: string) => string | null,
): OpportunityWriteInput {
  return {
    userId,
    externalId: record.externalId,
    provider,
    providerMetadata: record.providerMetadata,
    name: record.name,
    stageName: record.stage,
    amount: record.amount,
    closeDate: record.closeDate,
    isClosed: record.isClosed,
    isWon: record.isWon,
    ownerExternalId: record.ownerExternalId,
    accountId: record.accountExternalId
      ? accountIdLookup(record.accountExternalId)
      : null,
    pipelineExternalId: record.pipelineExternalId,
  };
}

export function canonicalToAccountWrite(
  userId: string,
  provider: string,
  record: CanonicalAccount,
  accountIdLookup: (externalId: string) => string | null,
): AccountWriteInput {
  return {
    userId,
    externalId: record.externalId,
    provider,
    providerMetadata: record.providerMetadata,
    name: record.name,
    website: record.website,
    parentAccountId: record.parentAccountExternalId
      ? accountIdLookup(record.parentAccountExternalId)
      : null,
  };
}

export function canonicalToContactWrite(
  userId: string,
  provider: string,
  record: CanonicalContact,
  accountIdLookup: (externalId: string) => string | null,
): ContactWriteInput {
  return {
    userId,
    externalId: record.externalId,
    provider,
    providerMetadata: record.providerMetadata,
    firstName: record.firstName,
    lastName: record.lastName,
    email: record.email,
    accountId: record.accountExternalId
      ? accountIdLookup(record.accountExternalId)
      : null,
  };
}

/** Narrow `CanonicalAssociation` for the opportunity_contact junction. */
export function isOpportunityContactAssociation(
  record: CanonicalAssociation,
): boolean {
  return record.type === 'opportunity_contact';
}
