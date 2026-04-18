/**
 * Salesforce client request/response types + error shapes.
 *
 * All types reflect what the REST / Bulk 2.0 API actually returns.
 * Scope deliberately narrow — only what the clients consume. The adapter
 * (B3) translates these into canonical models.
 */

/** Credentials a client method needs — passed at call time, not stored. */
export interface SalesforceCredentials {
  accessToken: string;
  instanceUrl: string;
}

/** `/services/data/v{N}/query` response shape. */
export interface SalesforceQueryResponse<T> {
  totalSize: number;
  done: boolean;
  nextRecordsUrl?: string;
  records: T[];
}

/** Generic record row — every SObject has `attributes` + dynamic fields. */
export interface SalesforceRecord {
  attributes: { type: string; url: string };
  Id?: string;
  [field: string]: unknown;
}

/** `/sobjects/{Object}` describe response — we only surface the parts we use. */
export interface SalesforceDescribeResponse {
  name: string;
  label: string;
  labelPlural: string;
  custom: boolean;
  fields: SalesforceFieldDescriptor[];
  recordTypeInfos: SalesforceRecordTypeInfo[];
  childRelationships?: SalesforceChildRelationship[];
}

export interface SalesforceFieldDescriptor {
  name: string;
  label: string;
  type: string;
  custom: boolean;
  nillable: boolean;
  updateable: boolean;
  createable: boolean;
  picklistValues: Array<{
    value: string;
    label: string;
    active: boolean;
    defaultValue: boolean;
  }>;
  referenceTo: string[];
}

export interface SalesforceRecordTypeInfo {
  recordTypeId: string;
  name: string;
  developerName: string;
  active: boolean;
  available: boolean;
  defaultRecordTypeMapping: boolean;
  master: boolean;
}

export interface SalesforceChildRelationship {
  childSObject: string;
  field: string;
  relationshipName: string | null;
}

export interface SalesforceDescribeGlobalResponse {
  encoding: string;
  maxBatchSize: number;
  sobjects: Array<{
    name: string;
    label: string;
    labelPlural: string;
    custom: boolean;
    queryable: boolean;
    updateable: boolean;
  }>;
}

/** Successful create via `/sobjects/{Object}` POST. */
export interface SalesforceCreateResponse {
  id: string;
  success: boolean;
  errors: unknown[];
}

/** Single error entry returned by SFDC REST on failures. */
export interface SalesforceApiError {
  errorCode: string;
  message: string;
  fields?: string[];
}

// ── Bulk API 2.0 ─────────────────────────────────────────────────

export type BulkOperation = 'insert' | 'update' | 'upsert' | 'delete';

/** `/jobs/ingest` create response. */
export interface BulkJob {
  id: string;
  operation: BulkOperation;
  object: string;
  createdById: string;
  createdDate: string;
  systemModstamp: string;
  state: BulkJobState;
  concurrencyMode: string;
  contentType: 'CSV';
  apiVersion: number;
  contentUrl: string;
  lineEnding: 'LF' | 'CRLF';
  columnDelimiter: string;
}

export type BulkJobState =
  | 'Open'
  | 'UploadComplete'
  | 'InProgress'
  | 'JobComplete'
  | 'Aborted'
  | 'Failed';

export interface BulkJobStatus extends BulkJob {
  numberRecordsProcessed: number;
  numberRecordsFailed: number;
  retries: number;
  totalProcessingTime: number;
  apexProcessingTime: number;
  apiActiveProcessingTime: number;
}

/** Final shape returned to the caller once a job reaches a terminal state. */
export interface BulkResult {
  job: BulkJobStatus;
  successful: boolean;
}

/**
 * Minimal fetch contract — narrower than `typeof fetch` so it's assignable
 * across Node/Bun/Web lib variants that add extra properties like
 * `preconnect` on Bun. Clients only need call semantics, not the extras.
 */
export type FetchLike = (
  input: string | URL | Request,
  init?: RequestInit,
) => Promise<Response>;
