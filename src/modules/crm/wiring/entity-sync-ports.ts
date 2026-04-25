import type { Account } from '@modules/accounts/account.entity';
import type { Contact } from '@modules/contacts/contact.entity';
import type { Opportunity } from '@modules/opportunities/opportunity.entity';
import type { AccountRepository } from '@modules/accounts/account.repository';
import type { AccountService } from '@modules/accounts/account.service';
import type { ContactRepository } from '@modules/contacts/contact.repository';
import type { ContactService } from '@modules/contacts/contact.service';
import type { OpportunityRepository } from '@modules/opportunities/opportunity.repository';
import type { OpportunityService } from '@modules/opportunities/opportunity.service';
import type { FieldDefinitionRepository } from '@modules/field_definitions/field_definition.repository';
import type { FieldValueService } from '@modules/field_values/field_value.service';
import type { DrizzleClient, DrizzleTx } from '@shared/types/drizzle';
import type {
  AccountSyncPort,
  AccountWriteInput,
  ContactSyncPort,
  ContactWriteInput,
  FieldValueSyncPort,
  OpportunitySyncPort,
  OpportunityWriteInput,
  TransactionRunner,
} from '../use-cases/sync-crm-entities.contracts';
import type { CrmEntityType } from '@integrations/ports/crm-types';

/**
 * Wiring adapters — real codegen-generated services → B4/B5/B6 SyncPort
 * interfaces. Factory functions (no wrapper classes) keep DI surface thin
 * and match team-lead's pattern.
 *
 * The transaction boundary is per-record: each persistRecord call opens
 * its own tx (the sync use case's outer tx wrap is also honored — the
 * inner upsertFieldsTransactional accepts an existing tx).
 */

export function createOpportunitySyncPort(
  service: OpportunityService,
  repo: OpportunityRepository,
): OpportunitySyncPort {
  return {
    async findByUserIdAndExternalId(userId, externalId) {
      const row = await repo.findByUserIdAndExternalId(userId, externalId);
      if (!row) return null;
      return {
        id: row.id,
        name: row.name,
        stageName: row.stageName,
        amount: row.amount,
        closeDate: row.closeDate,
        isClosed: row.isClosed,
        isWon: row.isWon,
        ownerExternalId: row.ownerExternalId,
        accountId: row.accountId,
      };
    },
    async create(input) {
      const row = await service.create(canonToOpportunityInsert(input));
      return { id: row.id, externalId: row.externalId };
    },
    async update(id, input) {
      const row = await service.update(id, canonToOpportunityInsert(input as OpportunityWriteInput));
      return { id: row.id };
    },
  };
}

export function createAccountSyncPort(
  service: AccountService,
  repo: AccountRepository,
): AccountSyncPort {
  return {
    async findByUserIdAndExternalId(userId, externalId) {
      const row = await repo.findByUserIdAndExternalId(userId, externalId);
      if (!row) return null;
      return {
        id: row.id,
        name: row.name,
        website: row.website,
        parentAccountId: row.parentAccountId,
      };
    },
    async create(input) {
      const row = await service.create(canonToAccountInsert(input));
      return { id: row.id, externalId: row.externalId };
    },
    async update(id, input) {
      const row = await service.update(id, canonToAccountInsert(input as AccountWriteInput));
      return { id: row.id };
    },
  };
}

export function createContactSyncPort(
  service: ContactService,
  repo: ContactRepository,
): ContactSyncPort {
  return {
    async findByUserIdAndExternalId(userId, externalId) {
      const row = await repo.findByUserIdAndExternalId(userId, externalId);
      if (!row) return null;
      return {
        id: row.id,
        firstName: row.firstName,
        lastName: row.lastName,
        email: row.email,
        accountId: row.accountId,
      };
    },
    async create(input) {
      const row = await service.create(canonToContactInsert(input));
      return { id: row.id, externalId: row.externalId };
    },
    async update(id, input) {
      const row = await service.update(id, canonToContactInsert(input as ContactWriteInput));
      return { id: row.id };
    },
  };
}

/**
 * FieldValue port — wraps FieldValueService.upsertFieldsTransactional with a
 * fresh tx. The sync use case owns the outer transaction via TransactionRunner;
 * this adapter delegates to the service's compound method which expects a tx.
 *
 * Idempotency contract (per ADR-13 revised): pre-fetches the current merged
 * EAV bag for (entityId, entityType) and diffs it against the incoming
 * filtered bag. Returns false (no write, no events) when every cell already
 * matches. Returns true when at least one cell would change.
 */
export function createFieldValueSyncPort(
  service: FieldValueService,
  fieldDefRepo: FieldDefinitionRepository,
  db: DrizzleClient,
): FieldValueSyncPort {
  return {
    async upsertFieldsForEntity(userId, entityType, entityId, fields) {
      if (!fields || Object.keys(fields).length === 0) return false;
      // Filter to only keys with a FieldDefinition row. Per ADR-8 adapters
      // emit the whole bag (core + custom); core columns are materialized
      // via the entity service (accounts.name, opportunities.stage_name, …),
      // and EAV only stores the truly-dynamic extras defined by the schema
      // sync (B6). Anything without a FieldDefinition is silently skipped.
      const defs = await fieldDefRepo.findByUserIdAndEntityType(
        userId,
        entityType,
      );
      const known = new Set(defs.map((d) => d.key));
      const filtered: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(fields)) {
        if (known.has(k)) filtered[k] = v;
      }
      if (Object.keys(filtered).length === 0) return false;

      // Cross-domain READ (allowed at use-case-adjacent wiring per ADR-004):
      // pull current merged bag and short-circuit when identical. Saves the
      // SQL UPDATE + the field_value lifecycle event emission cascade.
      const existing = await service.findMergedByEntity(entityType, entityId);
      if (eavBagEquals(existing, filtered)) return false;

      await db.transaction(async (tx) => {
        await service.upsertFieldsTransactional(
          entityType,
          entityId,
          userId,
          filtered,
          tx as DrizzleTx,
        );
      });
      return true;
    },
  };
}

/**
 * EAV cell equality. Compares only the keys present in `incoming` — keys in
 * `existing` not present in `incoming` are ignored (sync only ever overwrites
 * keys it is told about; absence in the incoming bag is not a deletion).
 *
 * Numeric-string tolerance: HubSpot/SFDC return ID-like fields (hs_object_id,
 * associatedcompanyid, etc.) as JSON strings, but historical writes have
 * landed some of those values as JSONB numbers. JSON.stringify alone would
 * see `"123"` ≠ `123` and force a write every sync. Same precedent as
 * subsystems/sync/runtime/deep-equal-differ.ts.
 */
function eavBagEquals(
  existing: Record<string, unknown>,
  incoming: Record<string, unknown>,
): boolean {
  for (const [k, v] of Object.entries(incoming)) {
    if (!eavValueEquals(existing[k], v)) return false;
  }
  return true;
}

function eavValueEquals(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (a === null || a === undefined) return b === null || b === undefined;
  if (b === null || b === undefined) return false;
  if (typeof a === 'string' && typeof b === 'number') return a === String(b);
  if (typeof a === 'number' && typeof b === 'string') return String(a) === b;
  return JSON.stringify(a) === JSON.stringify(b);
}

export function createTransactionRunner(db: DrizzleClient): TransactionRunner {
  return {
    async run<T>(op: () => Promise<T>): Promise<T> {
      return db.transaction(async () => op());
    },
  };
}

// ── Canonical → Drizzle insert shape translators ─────────────────

function canonToOpportunityInsert(
  input: OpportunityWriteInput,
): Partial<Opportunity> {
  return {
    userId: input.userId,
    externalId: input.externalId,
    provider: input.provider,
    providerMetadata: input.providerMetadata,
    name: input.name,
    stageName: input.stageName,
    amount:
      input.amount !== null && input.amount !== undefined
        ? String(input.amount)
        : null,
    closeDate: input.closeDate,
    isClosed: input.isClosed,
    isWon: input.isWon,
    ownerExternalId: input.ownerExternalId,
    accountId: input.accountId,
  };
}

function canonToAccountInsert(input: AccountWriteInput): Partial<Account> {
  return {
    userId: input.userId,
    externalId: input.externalId,
    provider: input.provider,
    providerMetadata: input.providerMetadata,
    name: input.name,
    website: input.website,
    parentAccountId: input.parentAccountId,
  };
}

function canonToContactInsert(input: ContactWriteInput): Partial<Contact> {
  return {
    userId: input.userId,
    externalId: input.externalId,
    provider: input.provider,
    providerMetadata: input.providerMetadata,
    firstName: input.firstName,
    lastName: input.lastName,
    email: input.email,
    accountId: input.accountId,
  };
}

/** Narrow the CrmEntityType → which ports participate in dual-write. */
export const DUAL_WRITE_ENTITY_TYPES: readonly CrmEntityType[] = [
  'opportunity',
  'account',
  'contact',
];
