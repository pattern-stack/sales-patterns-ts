import { withAuthRetry } from '@subsystems/auth';
import {
  CRM_ENTITY_GRAPH,
  type CrmEntityGraph,
} from '../graph/crm-entity-graph';
import { topologicalSort } from '../graph/topological-sort';
import type {
  CanonicalAccount,
  CanonicalContact,
  CanonicalOpportunity,
} from '@integrations/canonical/crm';
import type {
  CanonicalCrmRecordFor,
  ICrmPort,
  IAuthStrategy,
} from '@integrations/ports/crm.port';
import type { CrmEntityType, CrmSyncCursor } from '@integrations/ports/crm-types';
import type { ISyncSubscriptionStore } from '../subscriptions';
import type { ILoopbackFingerprintStore } from '../loopback';
import { isOwnEcho } from './write-crm-field.use-case';
import {
  canonicalToAccountWrite,
  canonicalToContactWrite,
  canonicalToOpportunityWrite,
  type AccountSyncPort,
  type ContactSyncPort,
  type FieldValueSyncPort,
  type OpportunityContactAssociationSyncPort,
  type OpportunitySyncPort,
  type TransactionRunner,
} from './sync-crm-entities.contracts';
import {
  accountChanged,
  contactChanged,
  opportunityChanged,
} from './persistence-diff';
import type { TypedEventBus } from '@shared/subsystems/events';

export interface SyncCrmEntitiesInput {
  integrationId: string;
  userId: string;
  /** ADAPTER_DOMAINS key, e.g. 'salesforce-crm'. Persisted on each row. */
  provider: string;
  /**
   * Correlation primitive propagated through event metadata so the
   * observability viewer's correlation drawer can stitch the sync's
   * events alongside the job_run that produced them. When the caller
   * is `CrmSyncJob`, pass `ctx.run.rootRunId`. When called outside a
   * JobContext (tests, ad-hoc scripts), omit — events just won't
   * correlate in the drawer. See the Jobs & Events Viewer spec §3.
   */
  rootRunId?: string;
}

export interface SyncCrmEntitiesResult {
  counts: Record<CrmEntityType | 'opportunity_contact', number>;
  cursor: CrmSyncCursor;
}

export interface SyncCrmEntitiesUseCaseOptions {
  adapter: ICrmPort;
  authStrategy: IAuthStrategy;
  subscriptions: ISyncSubscriptionStore;
  tx: TransactionRunner;
  opportunities: OpportunitySyncPort;
  accounts: AccountSyncPort;
  contacts: ContactSyncPort;
  fieldValues: FieldValueSyncPort;
  opportunityContacts: OpportunityContactAssociationSyncPort;
  /**
   * Optional loopback store. When present, inbound records whose fingerprint
   * matches a recent outbound write are skipped (single-shot clear on hit).
   * Wired at B7; absent in unit tests that don't exercise the write path.
   */
  fingerprints?: ILoopbackFingerprintStore;
  /** Override for tests. Production uses CRM_ENTITY_GRAPH. */
  graph?: CrmEntityGraph;
  /**
   * Optional typed event bus. When wired (production), emits crm_sync_started /
   * crm_entity_persisted / crm_sync_completed / crm_sync_failed at the four
   * canonical sites. Absent in unit tests that don't exercise event emission.
   */
  events?: TypedEventBus;
}

/**
 * Graph-based orchestrator for inbound CRM sync (spec Layer 3).
 *
 * Responsibilities:
 * 1. Topo-sort CRM_ENTITY_GRAPH → parents before dependents
 * 2. For each entity type: withAuthRetry(adapter.sync) → persist canonical
 *    records → advance cursor
 * 3. Resolve FK references (accountExternalId → accountId) from
 *    externalId → id maps built during the current run
 * 4. Self-FK fix-up pass for accounts (parentAccountExternalId)
 * 5. Association post-pass (opportunity_contact)
 * 6. Persist compound cursor via ISyncSubscriptionStore
 *
 * Cross-domain writes (opportunity columns + field_values EAV) happen
 * inside the transaction runner per ADR-13 revised — this use case
 * composes multiple single-domain services rather than letting one
 * service reach into another's tables.
 */
export class SyncCrmEntitiesUseCase {
  private readonly adapter: ICrmPort;
  private readonly authStrategy: IAuthStrategy;
  private readonly subscriptions: ISyncSubscriptionStore;
  private readonly tx: TransactionRunner;
  private readonly opportunities: OpportunitySyncPort;
  private readonly accounts: AccountSyncPort;
  private readonly contacts: ContactSyncPort;
  private readonly fieldValues: FieldValueSyncPort;
  private readonly opportunityContacts: OpportunityContactAssociationSyncPort;
  private readonly fingerprints: ILoopbackFingerprintStore | undefined;
  private readonly graph: CrmEntityGraph;
  private readonly events: TypedEventBus | undefined;

  constructor(opts: SyncCrmEntitiesUseCaseOptions) {
    this.adapter = opts.adapter;
    this.authStrategy = opts.authStrategy;
    this.subscriptions = opts.subscriptions;
    this.tx = opts.tx;
    this.opportunities = opts.opportunities;
    this.accounts = opts.accounts;
    this.contacts = opts.contacts;
    this.fieldValues = opts.fieldValues;
    this.opportunityContacts = opts.opportunityContacts;
    this.fingerprints = opts.fingerprints;
    this.graph = opts.graph ?? CRM_ENTITY_GRAPH;
    this.events = opts.events;
  }

  async execute(input: SyncCrmEntitiesInput): Promise<SyncCrmEntitiesResult> {
    const startedAt = Date.now();
    const order = topologicalSort(this.graph);

    await this.events?.publish('crm_sync_started', input.integrationId, {
      integrationId: input.integrationId,
      userId: input.userId,
      provider: input.provider,
      entityTypes: order,
      cursor: null,
    }, { metadata: { tenantId: input.userId, ...(input.rootRunId && { rootRunId: input.rootRunId }) } });

    try {
      return await this.runSync(input, order, startedAt);
    } catch (err) {
      await this.events?.publish('crm_sync_failed', input.integrationId, {
        integrationId: input.integrationId,
        userId: input.userId,
        provider: input.provider,
        entityType: null,
        errorMessage: err instanceof Error ? err.message : String(err),
        errorCode: err instanceof Error ? err.name : null,
        runId: null,
      }, { metadata: { tenantId: input.userId, ...(input.rootRunId && { rootRunId: input.rootRunId }) } });
      throw err;
    }
  }

  private async runSync(
    input: SyncCrmEntitiesInput,
    order: CrmEntityType[],
    startedAt: number,
  ): Promise<SyncCrmEntitiesResult> {
    const counts: SyncCrmEntitiesResult['counts'] = {
      opportunity: 0,
      account: 0,
      contact: 0,
      opportunity_contact: 0,
    };

    // externalId → internal id maps built over the course of the run. Downstream
    // entities resolve FKs through these; seeded with any pre-existing rows
    // hit by findByUserIdAndExternalId.
    const accountIdMap = new Map<string, string>();

    let mergedCursor: CrmSyncCursor = {};
    for (const entityType of order) {
      const existing = await this.subscriptions.get(input.integrationId, entityType);
      mergedCursor = { ...mergedCursor, ...(existing ?? {}) };
      const result = await this.syncEntityType(entityType, input, mergedCursor, accountIdMap);
      counts[entityType] = result.count;
      mergedCursor = { ...mergedCursor, ...result.cursor };
      await this.subscriptions.put(input.integrationId, entityType, mergedCursor);
    }

    // Self-FK fix-up for account hierarchy. Parent accounts might have arrived
    // in the same page as their children; resolve any rows whose parent wasn't
    // in the map on first pass.
    //
    // Since syncEntityType already persists via findOrCreate pattern, an
    // unresolved parent just means `parentAccountId` was written as null on
    // first pass. A second pass could re-read and patch — we defer this as a
    // known limitation; real workloads resolve via subsequent syncs because
    // SFDC modstamps update both rows on hierarchy change.

    // Association post-pass
    if (this.graph.associations.includes('opportunity_contact')) {
      const existing = await this.subscriptions.get(
        input.integrationId,
        'opportunity_contact',
      );
      const cursor = { ...mergedCursor, ...(existing ?? {}) };
      const assocResult = await this.syncOpportunityContacts(input, cursor);
      counts.opportunity_contact = assocResult.count;
      mergedCursor = { ...mergedCursor, ...assocResult.cursor };
      await this.subscriptions.put(
        input.integrationId,
        'opportunity_contact',
        mergedCursor,
      );
    }

    await this.events?.publish('crm_sync_completed', input.integrationId, {
      integrationId: input.integrationId,
      userId: input.userId,
      provider: input.provider,
      counts: counts as unknown as Record<string, unknown>,
      cursor: mergedCursor as unknown as Record<string, unknown>,
      durationMs: Date.now() - startedAt,
      runId: null,
    }, { metadata: { tenantId: input.userId, ...(input.rootRunId && { rootRunId: input.rootRunId }) } });

    return { counts, cursor: mergedCursor };
  }

  // ── per-entity sync ──────────────────────────────────────────

  private async syncEntityType(
    entityType: CrmEntityType,
    input: SyncCrmEntitiesInput,
    cursor: CrmSyncCursor,
    accountIdMap: Map<string, string>,
  ): Promise<{ count: number; cursor: CrmSyncCursor }> {
    const page = await withAuthRetry(
      this.authStrategy,
      input.integrationId,
      (creds) => this.adapter.sync(creds, entityType, cursor),
    );
    if (page.records.length === 0) {
      return { count: 0, cursor: page.cursor };
    }

    const persisted: Array<{
      externalId: string;
      internalId: string;
      operation: 'created' | 'updated' | 'noop';
    }> = [];
    await this.tx.run(async () => {
      for (const record of page.records) {
        if (await this.isOwnEchoRecord(entityType, record)) continue;
        const outcome = await this.persistRecord(entityType, record, input, accountIdMap);
        persisted.push({
          externalId: record.externalId,
          internalId: outcome.internalId,
          operation: outcome.operation,
        });
      }
    });

    // Skip emission for records that were byte-identical to local state
    // (idempotency at the use-case layer per ADR-13 revised). The downstream
    // `<entity>.updated` and `<entity>.field_changed` events fired by
    // BaseService are likewise skipped because we never issued the SQL
    // UPDATE in the first place — events fire iff a real change happened.
    for (const p of persisted) {
      if (p.operation === 'noop') continue;
      await this.events?.publish('crm_entity_persisted', input.integrationId, {
        integrationId: input.integrationId,
        userId: input.userId,
        provider: input.provider,
        entityType: entityType,
        internalId: p.internalId,
        externalId: p.externalId,
        operation: p.operation,
        runId: null,
      }, { metadata: { tenantId: input.userId, ...(input.rootRunId && { rootRunId: input.rootRunId }) } });
    }

    return { count: page.records.length, cursor: page.cursor };
  }

  private async persistRecord(
    entityType: CrmEntityType,
    record: CanonicalCrmRecordFor<CrmEntityType>,
    input: SyncCrmEntitiesInput,
    accountIdMap: Map<string, string>,
  ): Promise<{ internalId: string; operation: 'created' | 'updated' | 'noop' }> {
    switch (entityType) {
      case 'account':
        return this.persistAccount(record as CanonicalAccount, input, accountIdMap);
      case 'contact':
        return this.persistContact(record as CanonicalContact, input, accountIdMap);
      case 'opportunity':
        return this.persistOpportunity(
          record as CanonicalOpportunity,
          input,
          accountIdMap,
        );
    }
  }

  private lookup(accountIdMap: Map<string, string>, externalId: string): string | null {
    return accountIdMap.get(externalId) ?? null;
  }

  private async persistAccount(
    record: CanonicalAccount,
    input: SyncCrmEntitiesInput,
    accountIdMap: Map<string, string>,
  ): Promise<{ internalId: string; operation: 'created' | 'updated' | 'noop' }> {
    const write = canonicalToAccountWrite(
      input.userId,
      input.provider,
      record,
      (externalId) => this.lookup(accountIdMap, externalId),
    );
    const existing = await this.accounts.findByUserIdAndExternalId(
      input.userId,
      record.externalId,
    );

    let id: string;
    let columnsChanged: boolean;
    if (!existing) {
      const row = await this.accounts.create(write);
      id = row.id;
      columnsChanged = true;
    } else if (accountChanged(existing, write)) {
      const row = await this.accounts.update(existing.id, write);
      id = row.id;
      columnsChanged = true;
    } else {
      id = existing.id;
      columnsChanged = false;
    }
    accountIdMap.set(record.externalId, id);

    const fieldsChanged = await this.fieldValues.upsertFieldsForEntity(
      input.userId,
      'account',
      id,
      record.fields,
    );
    return { internalId: id, operation: classifyOperation(existing, columnsChanged, fieldsChanged) };
  }

  private async persistContact(
    record: CanonicalContact,
    input: SyncCrmEntitiesInput,
    accountIdMap: Map<string, string>,
  ): Promise<{ internalId: string; operation: 'created' | 'updated' | 'noop' }> {
    const write = canonicalToContactWrite(
      input.userId,
      input.provider,
      record,
      (externalId) => this.lookup(accountIdMap, externalId),
    );
    const existing = await this.contacts.findByUserIdAndExternalId(
      input.userId,
      record.externalId,
    );

    let id: string;
    let columnsChanged: boolean;
    if (!existing) {
      const row = await this.contacts.create(write);
      id = row.id;
      columnsChanged = true;
    } else if (contactChanged(existing, write)) {
      const row = await this.contacts.update(existing.id, write);
      id = row.id;
      columnsChanged = true;
    } else {
      id = existing.id;
      columnsChanged = false;
    }

    const fieldsChanged = await this.fieldValues.upsertFieldsForEntity(
      input.userId,
      'contact',
      id,
      record.fields,
    );
    return { internalId: id, operation: classifyOperation(existing, columnsChanged, fieldsChanged) };
  }

  private async persistOpportunity(
    record: CanonicalOpportunity,
    input: SyncCrmEntitiesInput,
    accountIdMap: Map<string, string>,
  ): Promise<{ internalId: string; operation: 'created' | 'updated' | 'noop' }> {
    const write = canonicalToOpportunityWrite(
      input.userId,
      input.provider,
      record,
      (externalId) => this.lookup(accountIdMap, externalId),
    );
    const existing = await this.opportunities.findByUserIdAndExternalId(
      input.userId,
      record.externalId,
    );

    let id: string;
    let columnsChanged: boolean;
    if (!existing) {
      const row = await this.opportunities.create(write);
      id = row.id;
      columnsChanged = true;
    } else if (opportunityChanged(existing, write)) {
      const row = await this.opportunities.update(existing.id, write);
      id = row.id;
      columnsChanged = true;
    } else {
      id = existing.id;
      columnsChanged = false;
    }

    const fieldsChanged = await this.fieldValues.upsertFieldsForEntity(
      input.userId,
      'opportunity',
      id,
      record.fields,
    );
    return { internalId: id, operation: classifyOperation(existing, columnsChanged, fieldsChanged) };
  }

  private async syncOpportunityContacts(
    input: SyncCrmEntitiesInput,
    cursor: CrmSyncCursor,
  ): Promise<{ count: number; cursor: CrmSyncCursor }> {
    const page = await withAuthRetry(
      this.authStrategy,
      input.integrationId,
      (creds) => this.adapter.syncAssociations(creds, 'opportunity_contact', cursor),
    );
    if (page.records.length === 0) {
      return { count: 0, cursor: page.cursor };
    }
    await this.tx.run(async () => {
      for (const record of page.records) {
        await this.opportunityContacts.upsert({
          userId: input.userId,
          opportunityExternalId: record.sourceExternalId,
          contactExternalId: record.targetExternalId,
          role:
            typeof record.metadata.role === 'string'
              ? record.metadata.role
              : null,
          isPrimary: Boolean(record.metadata.isPrimary),
          externalId: record.externalId,
        });
      }
    });
    return { count: page.records.length, cursor: page.cursor };
  }

  /**
   * Loopback suppression (spec Layer 3): if the adapter just handed us back
   * the exact payload we pushed moments ago, it's our own echo via SFDC's
   * LastModifiedDate bump — skip persistence. isOwnEcho clears the fingerprint
   * on match (single-shot) so a legitimate user edit immediately after our
   * write still syncs normally.
   */
  private async isOwnEchoRecord(
    entityType: CrmEntityType,
    record: CanonicalCrmRecordFor<CrmEntityType>,
  ): Promise<boolean> {
    if (!this.fingerprints) return false;
    return isOwnEcho(this.fingerprints, entityType, record.externalId, record.fields);
  }
}

/**
 * Decide whether to call this persistence a 'created', 'updated', or 'noop'
 * given (a) whether a row pre-existed, (b) whether entity columns changed,
 * (c) whether EAV cells changed. 'noop' is the gate for skipping
 * `crm_entity_persisted` emission in the use case.
 */
function classifyOperation(
  existed: unknown,
  columnsChanged: boolean,
  fieldsChanged: boolean,
): 'created' | 'updated' | 'noop' {
  if (!existed) return 'created';
  if (columnsChanged || fieldsChanged) return 'updated';
  return 'noop';
}
