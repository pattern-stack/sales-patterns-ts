import type {
  CanonicalAccount,
  CanonicalAssociation,
  CanonicalContact,
  CanonicalOpportunity,
  CanonicalRecordType,
  CanonicalStage,
  CrmFieldDescriptor,
  CrmPicklistValues,
} from '../models';
import { CanonicalStageState } from '../ports/crm-types';
import type {
  DescribeSObjectResult,
  SalesforceFieldDescriptor,
  SalesforceRecord,
} from '../clients';
import { SALESFORCE_CORE_FIELDS } from './salesforce-field-sets';

/**
 * SFDC → canonical translation.
 *
 * Per ADR-8 the canonical `fields` bag carries every provider-keyed field
 * (core + custom). Mapped properties (name, stage, amount, …) are the
 * typed projection of the same data. A use case splits the bag downstream
 * into table columns + EAV rows.
 */

function parseDate(value: unknown): Date | null {
  if (typeof value !== 'string' || value.length === 0) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

function toNumber(value: unknown): number | null {
  if (value == null) return null;
  const n = Number(value);
  return Number.isNaN(n) ? null : n;
}

function pickFields(
  record: SalesforceRecord,
  exclude: readonly string[] = ['attributes'],
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(record)) {
    if (exclude.includes(k)) continue;
    out[k] = v;
  }
  return out;
}

function providerMetadata(record: SalesforceRecord): Record<string, unknown> {
  return { sobjectType: record.attributes?.type, sobjectUrl: record.attributes?.url };
}

export function toCanonicalOpportunity(record: SalesforceRecord): CanonicalOpportunity {
  const id = record.Id;
  if (typeof id !== 'string') {
    throw new Error('Opportunity record missing Id');
  }
  return {
    type: 'opportunity',
    externalId: id,
    lastModifiedAt:
      parseDate(record.LastModifiedDate) ??
      parseDate(record.SystemModstamp) ??
      new Date(0),
    fields: pickFields(record),
    providerMetadata: providerMetadata(record),
    name: String(record.Name ?? ''),
    stage: typeof record.StageName === 'string' ? record.StageName : null,
    amount: toNumber(record.Amount),
    closeDate: parseDate(record.CloseDate),
    isClosed: Boolean(record.IsClosed),
    isWon: Boolean(record.IsWon),
    ownerExternalId: typeof record.OwnerId === 'string' ? record.OwnerId : null,
    accountExternalId: typeof record.AccountId === 'string' ? record.AccountId : null,
    recordTypeExternalId:
      typeof record.RecordTypeId === 'string' ? record.RecordTypeId : null,
    // SFDC has a single synthetic pipeline; stages are globally unique
    // per sobject, so there's no real pipeline id to stamp here.
    pipelineExternalId: 'default',
  };
}

export function toCanonicalAccount(record: SalesforceRecord): CanonicalAccount {
  const id = record.Id;
  if (typeof id !== 'string') {
    throw new Error('Account record missing Id');
  }
  return {
    type: 'account',
    externalId: id,
    lastModifiedAt:
      parseDate(record.LastModifiedDate) ??
      parseDate(record.SystemModstamp) ??
      new Date(0),
    fields: pickFields(record),
    providerMetadata: providerMetadata(record),
    name: String(record.Name ?? ''),
    website: typeof record.Website === 'string' ? record.Website : null,
    parentAccountExternalId:
      typeof record.ParentId === 'string' ? record.ParentId : null,
  };
}

export function toCanonicalContact(record: SalesforceRecord): CanonicalContact {
  const id = record.Id;
  if (typeof id !== 'string') {
    throw new Error('Contact record missing Id');
  }
  return {
    type: 'contact',
    externalId: id,
    lastModifiedAt:
      parseDate(record.LastModifiedDate) ??
      parseDate(record.SystemModstamp) ??
      new Date(0),
    fields: pickFields(record),
    providerMetadata: providerMetadata(record),
    firstName: typeof record.FirstName === 'string' ? record.FirstName : null,
    lastName: String(record.LastName ?? ''),
    email: typeof record.Email === 'string' ? record.Email : null,
    accountExternalId:
      typeof record.AccountId === 'string' ? record.AccountId : null,
  };
}

/** OpportunityContactRole junction → canonical association. */
export function toCanonicalOpportunityContactAssociation(
  record: SalesforceRecord,
): CanonicalAssociation {
  const id = typeof record.Id === 'string' ? record.Id : null;
  const oppId = record.OpportunityId;
  const contactId = record.ContactId;
  if (typeof oppId !== 'string' || typeof contactId !== 'string') {
    throw new Error('OpportunityContactRole missing OpportunityId/ContactId');
  }
  return {
    type: 'opportunity_contact',
    externalId: id,
    sourceExternalId: oppId,
    targetExternalId: contactId,
    metadata: {
      role: typeof record.Role === 'string' ? record.Role : null,
      isPrimary: Boolean(record.IsPrimary),
    },
  };
}

/** Describe field → canonical field descriptor for schema sync (B6). */
export function toCrmFieldDescriptor(
  field: SalesforceFieldDescriptor,
): CrmFieldDescriptor {
  return {
    key: field.name,
    label: field.label,
    type: field.type,
    isCustom: Boolean(field.custom),
    isRequired: !field.nillable,
    isPicklist: field.type === 'picklist' || field.type === 'multipicklist',
    referenceTo: field.referenceTo as string[] | undefined,
  };
}

export function toCanonicalRecordTypes(
  describe: DescribeSObjectResult,
): CanonicalRecordType[] {
  return (describe.recordTypeInfos ?? []).map((info) => ({
    externalId: info.recordTypeId,
    name: info.name,
    isActive: info.available,
    isDefault: info.defaultRecordTypeMapping,
  }));
}

export function toCrmPicklistValues(
  describe: DescribeSObjectResult,
): CrmPicklistValues {
  const out: CrmPicklistValues = {};
  for (const field of describe.fields ?? []) {
    if (field.type !== 'picklist' && field.type !== 'multipicklist') continue;
    out[field.name] = (field.picklistValues ?? []).map((v) => ({
      value: v.value,
      label: v.label ?? v.value,
      isDefault: Boolean(v.defaultValue),
      isActive: Boolean(v.active),
    }));
  }
  return out;
}

/**
 * Best-effort mapping from a provider-declared stage description to a
 * canonical state. Onboarding overrides this per-org; the default below
 * handles common SFDC stage names.
 *
 * This is a helper for B6 (SyncCrmSchemaUseCase). It's not authoritative —
 * the canonical_state column ultimately reflects the org's confirmed mapping.
 */
export function suggestCanonicalState(
  stageName: string,
  isClosed: boolean,
  isWon: boolean,
): CanonicalStageState {
  if (isClosed) {
    return isWon ? CanonicalStageState.ClosedWon : CanonicalStageState.ClosedLost;
  }
  const n = stageName.toLowerCase();
  if (/(propos|quote)/.test(n)) return CanonicalStageState.Proposing;
  if (/(negotia|contract|legal|review)/.test(n)) return CanonicalStageState.Negotiating;
  if (/(prospect|qualify|qualification)/.test(n)) return CanonicalStageState.Qualifying;
  return CanonicalStageState.Developing;
}

/** Helper: returns core SOQL field projection for an entity type. */
export { SALESFORCE_CORE_FIELDS };
