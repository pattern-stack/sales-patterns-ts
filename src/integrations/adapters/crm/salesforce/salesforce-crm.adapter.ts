import {
  SalesforceBulkClient,
  SalesforceRestClient,
  type ConnectionFactory,
  type SalesforceCredentials,
} from '@integrations/adapters/crm';
import type { CanonicalAssociation } from '@integrations/canonical/crm';
import type {
  CanonicalPipeline,
  CanonicalRecordType,
  CanonicalStage,
  CrmFieldDescriptor,
  CrmPicklistValues,
} from '@integrations/canonical/crm';
import type { CanonicalCrmRecord, CanonicalCrmRecordFor } from '@integrations/ports/crm.port';
import type {
  BackfillFilters,
  BackfillOptions,
  CrmCredentials,
  CrmSyncConfig,
  IAuthStrategy,
  ICrmPort,
  ISyncCapabilities,
  SyncResult,
} from '@integrations/ports/crm.port';
import type {
  CrmAssociationType,
  CrmEntityType,
  CrmSyncCursor,
} from '@integrations/ports/crm-types';
import type { CrmObjectMapping } from '@modules/crm/graph/crm-entity-graph';
import {
  SALESFORCE_CORE_FIELDS,
  suggestCanonicalState,
  toCanonicalAccount,
  toCanonicalContact,
  toCanonicalOpportunity,
  toCanonicalOpportunityContactAssociation,
  toCrmFieldDescriptor,
  toCrmPicklistValues,
  toCanonicalRecordTypes,
} from './salesforce-mapper';

export const DEFAULT_SALESFORCE_OBJECT_MAPPING: CrmObjectMapping = {
  opportunity: 'Opportunity',
  account: 'Account',
  contact: 'Contact',
};

export interface SalesforceCrmAdapterOptions {
  authStrategy: IAuthStrategy;
  /** Per-org object mapping (ADR-4). Defaults to standard SFDC names. */
  objectMapping?: CrmObjectMapping;
  /**
   * Connection factory forwarded to REST + Bulk clients. Tests inject; prod
   * leaves it undefined so each client falls back to its own default factory
   * (creates a fresh jsforce Connection per call).
   */
  connectionFactory?: ConnectionFactory;
}

const SYNC_PAGE_SIZE = 200;

/**
 * Salesforce implementation of ICrmPort (ADR-10).
 *
 * The adapter is a **translator**: it owns the SFDC-specific wire format
 * (SOQL, SObject names, picklist types, LastModifiedDate semantics) and
 * emits canonical models downstream. It does NOT speak to storage, events,
 * or the sync orchestrator — those are the use case's job (B4/B5/B6).
 *
 * Session-expiration is caught + retried once through `withRetry`; the
 * adapter fails hard if a refreshed token is still rejected. Per-call
 * credentials; no cached state.
 */
export class SalesforceCrmAdapter implements ICrmPort {
  readonly authStrategy: IAuthStrategy;
  readonly syncCapabilities: ISyncCapabilities = {
    inbound: ['polling'],
    outbound: ['single', 'batch'],
  };
  private readonly objectMapping: CrmObjectMapping;
  private readonly connectionFactory?: ConnectionFactory;

  constructor(opts: SalesforceCrmAdapterOptions) {
    this.authStrategy = opts.authStrategy;
    this.objectMapping = opts.objectMapping ?? DEFAULT_SALESFORCE_OBJECT_MAPPING;
    this.connectionFactory = opts.connectionFactory;
  }

  // ── ICrmPort — inbound sync ───────────────────────────────────

  async sync<T extends CrmEntityType>(
    credentials: CrmCredentials,
    entityType: T,
    cursor: CrmSyncCursor,
    config: CrmSyncConfig = {},
  ): Promise<SyncResult<CanonicalCrmRecordFor<T>, CrmSyncCursor>> {
    return this.withSfdc(credentials, async (sfdc) => {
      const objectName = this.objectFor(entityType);
      const soql = this.buildSyncSoql(entityType, cursor[entityType]);
      const rest = this.restClient(sfdc);
      const pageSize = config.pageSize ?? SYNC_PAGE_SIZE;

      const records: CanonicalCrmRecord[] = [];
      let cursorWatermark = cursor[entityType] ?? null;
      let page = 0;
      for await (const batch of rest.query(soql)) {
        for (const record of batch) {
          const canonical = this.canonicalize(entityType, record);
          records.push(canonical);
          const iso = canonical.lastModifiedAt.toISOString();
          if (!cursorWatermark || iso > cursorWatermark) {
            cursorWatermark = iso;
          }
        }
        page += 1;
        if (page * pageSize >= pageSize && records.length >= pageSize) {
          break;
        }
      }

      const nextCursor: CrmSyncCursor = {
        ...cursor,
        [entityType]: cursorWatermark ?? cursor[entityType],
      };
      return {
        records: records as CanonicalCrmRecordFor<T>[],
        cursor: nextCursor,
        hasMore: records.length >= pageSize,
      };
    });
  }

  async get<T extends CrmEntityType>(
    credentials: CrmCredentials,
    entityType: T,
    externalId: string,
  ): Promise<CanonicalCrmRecordFor<T> | null> {
    return this.withSfdc(credentials, async (sfdc) => {
      const rest = this.restClient(sfdc);
      const record = await rest.retrieve(
        this.objectFor(entityType),
        externalId,
        [...SALESFORCE_CORE_FIELDS[entityType]],
      );
      if (!record) return null;
      return this.canonicalize(entityType, record) as CanonicalCrmRecordFor<T>;
    });
  }

  async backfill<T extends CrmEntityType>(
    credentials: CrmCredentials,
    entityType: T,
    filters: BackfillFilters,
    options: BackfillOptions = {},
  ): Promise<SyncResult<CanonicalCrmRecordFor<T>, CrmSyncCursor>> {
    return this.withSfdc(credentials, async (sfdc) => {
      const soql = this.buildBackfillSoql(entityType, filters);
      const rest = this.restClient(sfdc);
      const pageSize = options.pageSize ?? SYNC_PAGE_SIZE;
      const records: CanonicalCrmRecord[] = [];
      for await (const batch of rest.query(soql)) {
        for (const record of batch) {
          records.push(this.canonicalize(entityType, record));
        }
        if (records.length >= pageSize) break;
      }
      return {
        records: records as CanonicalCrmRecordFor<T>[],
        cursor: {},
        hasMore: records.length >= pageSize,
      };
    });
  }

  async syncAssociations(
    credentials: CrmCredentials,
    associationType: CrmAssociationType,
    cursor: CrmSyncCursor,
  ): Promise<SyncResult<CanonicalAssociation, CrmSyncCursor>> {
    if (associationType !== 'opportunity_contact') {
      throw new Error(`Unsupported association type: ${associationType}`);
    }
    return this.withSfdc(credentials, async (sfdc) => {
      const rest = this.restClient(sfdc);
      const since = cursor.opportunity_contact;
      const whereClause = since
        ? ` WHERE SystemModstamp > ${since}`
        : '';
      const soql = `SELECT Id, OpportunityId, ContactId, Role, IsPrimary, SystemModstamp FROM OpportunityContactRole${whereClause} ORDER BY SystemModstamp ASC`;
      const records: CanonicalAssociation[] = [];
      let watermark = since ?? null;
      for await (const batch of rest.query(soql)) {
        for (const record of batch) {
          records.push(toCanonicalOpportunityContactAssociation(record));
          const stamp = record.SystemModstamp;
          if (typeof stamp === 'string' && (!watermark || stamp > watermark)) {
            watermark = stamp;
          }
        }
      }
      return {
        records,
        cursor: { ...cursor, opportunity_contact: watermark ?? cursor.opportunity_contact },
        hasMore: false,
      };
    });
  }

  // ── ICrmPort — outbound write ─────────────────────────────────

  async create(
    credentials: CrmCredentials,
    entityType: CrmEntityType,
    fields: Record<string, unknown>,
  ): Promise<{ externalId: string }> {
    return this.withSfdc(credentials, async (sfdc) => {
      const rest = this.restClient(sfdc);
      const result = await rest.create(this.objectFor(entityType), fields);
      return { externalId: result.id };
    });
  }

  async update(
    credentials: CrmCredentials,
    entityType: CrmEntityType,
    externalId: string,
    fields: Record<string, unknown>,
  ): Promise<void> {
    return this.withSfdc(credentials, async (sfdc) => {
      const rest = this.restClient(sfdc);
      await rest.update(this.objectFor(entityType), externalId, fields);
    });
  }

  /**
   * Batch update. Uses Bulk API 2.0 when the payload exceeds a threshold,
   * otherwise issues REST PATCHes in sequence. The threshold is based on
   * SFDC's 200-record collections cap; jobs of 200+ rows benefit from Bulk.
   */
  async updateMany(
    credentials: CrmCredentials,
    entityType: CrmEntityType,
    records: { externalId: string; fields: Record<string, unknown> }[],
  ): Promise<void> {
    if (records.length === 0) return;
    await this.withSfdc(credentials, async (sfdc) => {
      if (records.length >= 200) {
        const bulk = this.bulkClient(sfdc);
        const csv = this.recordsToCsv(records);
        await bulk.loadData(
          { object: this.objectFor(entityType), operation: 'update' },
          csv,
        );
        return;
      }
      const rest = this.restClient(sfdc);
      for (const row of records) {
        await rest.update(this.objectFor(entityType), row.externalId, row.fields);
      }
    });
  }

  // ── ICrmPort — schema discovery ───────────────────────────────

  async describeEntity(
    credentials: CrmCredentials,
    entityType: CrmEntityType,
  ): Promise<CrmFieldDescriptor[]> {
    return this.withSfdc(credentials, async (sfdc) => {
      const rest = this.restClient(sfdc);
      const describe = await rest.describe(this.objectFor(entityType));
      return (describe.fields ?? []).map(toCrmFieldDescriptor);
    });
  }

  async describeStages(
    credentials: CrmCredentials,
    _pipelineExternalId?: string,
  ): Promise<CanonicalStage[]> {
    return this.withSfdc(credentials, async (sfdc) => {
      const rest = this.restClient(sfdc);
      const soql =
        'SELECT Id, MasterLabel, SortOrder, IsClosed, IsWon, DefaultProbability FROM OpportunityStage ORDER BY SortOrder ASC';
      const stages: CanonicalStage[] = [];
      for await (const batch of rest.query(soql)) {
        for (const record of batch) {
          const name = String(record.MasterLabel ?? '');
          const isClosed = Boolean(record.IsClosed);
          const isWon = Boolean(record.IsWon);
          stages.push({
            externalId: String(record.Id ?? name),
            name,
            canonicalState: suggestCanonicalState(name, isClosed, isWon),
            pipelineExternalId: 'default',
            displayOrder: Number(record.SortOrder ?? 0),
            isClosed,
            isWon,
            probability:
              typeof record.DefaultProbability === 'number'
                ? record.DefaultProbability
                : null,
          });
        }
      }
      return stages;
    });
  }

  async describeRecordTypes(
    credentials: CrmCredentials,
    entityType: CrmEntityType,
  ): Promise<CanonicalRecordType[]> {
    return this.withSfdc(credentials, async (sfdc) => {
      const rest = this.restClient(sfdc);
      const describe = await rest.describe(this.objectFor(entityType));
      return toCanonicalRecordTypes(describe);
    });
  }

  async describePicklists(
    credentials: CrmCredentials,
    entityType: CrmEntityType,
    _recordTypeExternalId?: string,
  ): Promise<CrmPicklistValues> {
    return this.withSfdc(credentials, async (sfdc) => {
      const rest = this.restClient(sfdc);
      const describe = await rest.describe(this.objectFor(entityType));
      return toCrmPicklistValues(describe);
    });
  }

  /**
   * Reference data: SFDC has no per-org pipelines table. We emit a single
   * default pipeline so the canonical shape stays consistent across providers.
   * HubSpot returns real pipelines in the equivalent call.
   */
  async describePipelines(
    _credentials: CrmCredentials,
  ): Promise<CanonicalPipeline[]> {
    return [
      {
        externalId: 'default',
        name: 'Sales Pipeline',
        isDefault: true,
        displayOrder: 0,
      },
    ];
  }

  // ── internals ─────────────────────────────────────────────────

  private objectFor(entityType: CrmEntityType): string {
    return this.objectMapping[entityType];
  }

  private canonicalize(
    entityType: CrmEntityType,
    record: Parameters<typeof toCanonicalOpportunity>[0],
  ): CanonicalCrmRecord {
    switch (entityType) {
      case 'opportunity':
        return toCanonicalOpportunity(record);
      case 'account':
        return toCanonicalAccount(record);
      case 'contact':
        return toCanonicalContact(record);
    }
  }

  private buildSyncSoql(
    entityType: CrmEntityType,
    since: string | undefined,
  ): string {
    const fields = SALESFORCE_CORE_FIELDS[entityType].join(', ');
    const obj = this.objectFor(entityType);
    const whereClause = since ? ` WHERE SystemModstamp > ${since}` : '';
    return `SELECT ${fields} FROM ${obj}${whereClause} ORDER BY SystemModstamp ASC`;
  }

  private buildBackfillSoql(
    entityType: CrmEntityType,
    filters: BackfillFilters,
  ): string {
    const fields = SALESFORCE_CORE_FIELDS[entityType].join(', ');
    const obj = this.objectFor(entityType);
    const clauses: string[] = [];
    if (filters.modifiedSince) {
      clauses.push(`SystemModstamp > ${filters.modifiedSince.toISOString()}`);
    }
    if (filters.externalIds?.length) {
      const ids = filters.externalIds.map((id) => `'${this.escapeSoql(id)}'`).join(', ');
      clauses.push(`Id IN (${ids})`);
    }
    if (filters.recordTypeExternalIds?.length) {
      const rts = filters.recordTypeExternalIds
        .map((id) => `'${this.escapeSoql(id)}'`)
        .join(', ');
      clauses.push(`RecordTypeId IN (${rts})`);
    }
    const where = clauses.length > 0 ? ` WHERE ${clauses.join(' AND ')}` : '';
    return `SELECT ${fields} FROM ${obj}${where} ORDER BY SystemModstamp ASC`;
  }

  private escapeSoql(value: string): string {
    return value.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
  }

  private recordsToCsv(
    records: { externalId: string; fields: Record<string, unknown> }[],
  ): string {
    const columnSet = new Set<string>();
    columnSet.add('Id');
    for (const row of records) {
      for (const key of Object.keys(row.fields)) columnSet.add(key);
    }
    const columns = Array.from(columnSet);
    const header = columns.join(',');
    const lines = records.map((row) => {
      const values = columns.map((col) => {
        if (col === 'Id') return this.csvEscape(row.externalId);
        return this.csvEscape(row.fields[col]);
      });
      return values.join(',');
    });
    return [header, ...lines].join('\n') + '\n';
  }

  private csvEscape(value: unknown): string {
    if (value == null) return '';
    const s = String(value);
    if (/[",\n]/.test(s)) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  }

  private restClient(sfdc: SalesforceCredentials): SalesforceRestClient {
    return new SalesforceRestClient({
      credentials: sfdc,
      connectionFactory: this.connectionFactory,
    });
  }

  private bulkClient(sfdc: SalesforceCredentials): SalesforceBulkClient {
    return new SalesforceBulkClient({
      credentials: sfdc,
      connectionFactory: this.connectionFactory,
    });
  }

  private toSalesforceCredentials(creds: CrmCredentials): SalesforceCredentials {
    const instanceUrl = creds.instanceUrl;
    if (typeof instanceUrl !== 'string' || instanceUrl.length === 0) {
      throw new Error('Salesforce credentials missing instanceUrl');
    }
    const apiVersion =
      typeof creds.apiVersion === 'string' ? creds.apiVersion : undefined;
    return {
      accessToken: creds.accessToken,
      instanceUrl,
      apiVersion,
    };
  }

  /**
   * Narrow ICrmPort's CrmCredentials to the SalesforceCredentials shape the
   * clients expect. Retry-on-session-expired lives in the caller (B4's
   * sync use case) because it owns the integrationId ↔ credentials pairing
   * needed to call `authStrategy.resolve(id, { forceRefresh: true })`.
   * The adapter's job is to surface `SalesforceSessionExpiredError` clearly
   * and let the workflow recover.
   */
  private async withSfdc<R>(
    credentials: CrmCredentials,
    op: (sfdc: SalesforceCredentials) => Promise<R>,
  ): Promise<R> {
    const sfdc = this.toSalesforceCredentials(credentials);
    return op(sfdc);
  }
}
