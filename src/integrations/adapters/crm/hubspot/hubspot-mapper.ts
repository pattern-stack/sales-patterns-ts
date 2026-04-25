import type {
  HubSpotAssociationRef,
  HubSpotCompany,
  HubSpotContact,
  HubSpotDeal,
  HubSpotPipelineStage,
  HubSpotProperty,
} from '@integrations/adapters/crm/hubspot/clients/hubspot-rest.client';
import type {
  CanonicalAccount,
  CanonicalAssociation,
  CanonicalContact,
  CanonicalOpportunity,
  CrmFieldDescriptor,
} from '@integrations/canonical/crm';

/**
 * HubSpot → canonical translation.
 *
 * Mirrors `salesforce-mapper` in shape: every provider field lands on the
 * canonical `fields` bag; typed properties are the projection for table
 * columns. A use case splits the bag downstream into columns + EAV rows
 * (ADR-8 / ADR-13 revised).
 *
 * HubSpot properties arrive as strings (except booleans/numerics which the
 * API also returns as strings in most fields). This module normalizes
 * numeric/date strings into JS primitives for the typed projection; the
 * raw bag is preserved on `fields` for EAV fidelity.
 */

function parseDate(value: unknown): Date | null {
  if (value == null || value === '') return null;
  if (value instanceof Date) return value;
  const s = typeof value === 'string' ? value : String(value);
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d;
}

function toNumber(value: unknown): number | null {
  if (value == null || value === '') return null;
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isNaN(n) ? null : n;
}

function toBool(value: unknown): boolean {
  if (typeof value === 'boolean') return value;
  if (value === 'true') return true;
  return false;
}

function stringOrNull(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null;
}

/**
 * HubSpot returns a number of system-managed fields that mutate on every
 * fetch regardless of any user action — auto-incrementing time-in-stage
 * counters, lifecycle stage entered/exited timestamps, the system
 * last-modified timestamp. Without filtering them out at the adapter
 * layer they'd land in the canonical `fields` bag and force a non-noop
 * diff every sync (live-validated 2026-04-25 against the seed portal).
 *
 * Mirrors SFDC's `pickFields(record, exclude=['attributes'])` shape — the
 * adapter is the right place for provider-internal bookkeeping concerns.
 * Don't extend this list speculatively; add entries when an unstable
 * field is observed in a sync diff (per build-first-extract-later).
 *
 * When a third provider lands and the same shape repeats, lift to a
 * typed `unstableFields()` hook on a base CRM mapper. Until then,
 * per-provider literal lists stay clearer.
 */
const HUBSPOT_UNSTABLE_FIELDS: ReadonlySet<string> = new Set([
  // Auto-incrementing time-in-stage counters
  'hs_time_in_lead',
  'hs_time_in_opportunity',
  'hs_time_in_customer',
  'hs_time_in_subscriber',
  'hs_time_in_evangelist',
  'hs_time_in_other',
  'hs_v2_latest_time_in_lead',
  'hs_v2_cumulative_time_in_lead',
  // Stage entered/exited timestamps (advance when records move stages)
  'hs_date_entered_lead',
  'hs_date_exited_lead',
  'hs_v2_date_entered_lead',
  'hs_v2_date_exited_lead',
  'hs_date_exited_other',
  'hs_v2_date_entered_other',
  'hs_v2_date_exited_other',
  // System last-modified — already excluded at the column-diff layer via
  // DeepEqualDiffer.DEFAULT_IGNORE.lastModifiedAt; also drop from the EAV
  // bag so it can't drive a fields-bag diff.
  'hs_lastmodifieddate',
]);

function pickStableFields(
  props: Record<string, unknown>,
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(props)) {
    if (HUBSPOT_UNSTABLE_FIELDS.has(k)) continue;
    out[k] = v;
  }
  return out;
}

function providerMetadata<T extends { id: string; createdAt?: string; updatedAt?: string; archived?: boolean }>(
  rec: T,
): Record<string, unknown> {
  return {
    hubspotId: rec.id,
    createdAt: rec.createdAt,
    updatedAt: rec.updatedAt,
    archived: rec.archived ?? false,
  };
}

/**
 * Stage metadata snapshot consumed by the mapper to compute `isClosed` /
 * `isWon` without a round-trip to the pipeline describe endpoint. When
 * not provided, the mapper falls back to heuristics on the stage name.
 */
export interface HubSpotStageLookup {
  /** Map of `stageId → { isClosed, isWon }`. */
  readonly byStageId: ReadonlyMap<string, { isClosed: boolean; isWon: boolean }>;
}

/** Build a lookup from a list of pipeline stages (as returned by listPipelines). */
export function buildStageLookup(
  stages: readonly HubSpotPipelineStage[],
): HubSpotStageLookup {
  const map = new Map<string, { isClosed: boolean; isWon: boolean }>();
  for (const s of stages) {
    const isClosed = s.metadata.isClosed === 'true';
    const probability = s.metadata.probability != null ? Number(s.metadata.probability) : 0;
    const isWon = isClosed && probability >= 1;
    map.set(s.id, { isClosed, isWon });
  }
  return { byStageId: map };
}

/**
 * Heuristic fallback when no stage lookup is available. HubSpot's default
 * pipeline uses stages like `closedwon` / `closedlost` / `qualifiedtobuy`.
 */
function inferStageFlags(stageId: string | null): { isClosed: boolean; isWon: boolean } {
  if (!stageId) return { isClosed: false, isWon: false };
  const n = stageId.toLowerCase();
  if (n.includes('closedwon')) return { isClosed: true, isWon: true };
  if (n.includes('closedlost')) return { isClosed: true, isWon: false };
  return { isClosed: false, isWon: false };
}

export function toCanonicalOpportunity(
  deal: HubSpotDeal,
  stageLookup?: HubSpotStageLookup,
): CanonicalOpportunity {
  const props = deal.properties;
  const stageId = stringOrNull(props.dealstage);
  const lookupHit = stageId ? stageLookup?.byStageId.get(stageId) : undefined;
  const flags = lookupHit ?? inferStageFlags(stageId);
  return {
    type: 'opportunity',
    externalId: deal.id,
    lastModifiedAt:
      parseDate(props.hs_lastmodifieddate) ??
      parseDate(deal.updatedAt) ??
      new Date(0),
    fields: pickStableFields(props),
    providerMetadata: providerMetadata(deal),
    name: String(props.dealname ?? ''),
    stage: stageId,
    amount: toNumber(props.amount),
    closeDate: parseDate(props.closedate),
    isClosed: flags.isClosed,
    isWon: flags.isWon,
    ownerExternalId: stringOrNull(props.hubspot_owner_id),
    // HubSpot deal→company association is resolved via the associations API;
    // adapter stamps accountExternalId from the association lookup, not a property.
    accountExternalId: null,
    // HubSpot has no `recordTypeId` concept; pipeline variants fill that niche.
    recordTypeExternalId: null,
    // `properties.pipeline` is the pipeline external id on every deal.
    pipelineExternalId: stringOrNull(props.pipeline) ?? 'default',
  };
}

export function toCanonicalAccount(company: HubSpotCompany): CanonicalAccount {
  const props = company.properties;
  return {
    type: 'account',
    externalId: company.id,
    lastModifiedAt:
      parseDate(props.hs_lastmodifieddate) ??
      parseDate(company.updatedAt) ??
      new Date(0),
    fields: pickStableFields(props),
    providerMetadata: providerMetadata(company),
    name: String(props.name ?? ''),
    website:
      stringOrNull(props.website) ??
      // Many HubSpot portals seed `domain` but not `website`; fall through.
      (typeof props.domain === 'string' && props.domain.length > 0
        ? `https://${props.domain}`
        : null),
    // HubSpot doesn't have built-in account parenting. Custom `parent_company_id`
    // is honored when present.
    parentAccountExternalId: stringOrNull(props.parent_company_id),
  };
}

export function toCanonicalContact(contact: HubSpotContact): CanonicalContact {
  const props = contact.properties;
  return {
    type: 'contact',
    externalId: contact.id,
    lastModifiedAt:
      parseDate(props.hs_lastmodifieddate) ??
      parseDate(contact.updatedAt) ??
      new Date(0),
    fields: pickStableFields(props),
    providerMetadata: providerMetadata(contact),
    firstName: stringOrNull(props.firstname),
    lastName: String(props.lastname ?? ''),
    email: stringOrNull(props.email),
    // contact↔company is via associations API, not a property. Adapter
    // stamps accountExternalId from the resolved association.
    accountExternalId: null,
  };
}

/**
 * Build the opportunity→contact junctions for one deal. HubSpot surfaces
 * associations with labels; the typeId of the default `deal_to_contact`
 * link is 3. Custom labels (champion/decision_maker) need label discovery
 * against /crm/v4/associations/deal/contact/labels — deferred.
 */
export function toCanonicalOpportunityContactAssociations(
  dealExternalId: string,
  refs: readonly HubSpotAssociationRef[],
): CanonicalAssociation[] {
  return refs.map((ref) => {
    // Prefer a USER_DEFINED label when present; fall back to HUBSPOT_DEFINED.
    const labeled = ref.associationTypes.find((t) => t.category === 'USER_DEFINED' && t.label);
    const role = labeled?.label ?? null;
    return {
      type: 'opportunity_contact',
      externalId: null,
      sourceExternalId: dealExternalId,
      targetExternalId: ref.toObjectId,
      metadata: {
        role,
        // HubSpot has no first-class "primary contact" flag. Surface it if
        // a custom association label names it explicitly.
        isPrimary: role === 'primary' || role === 'Primary',
        associationTypeIds: ref.associationTypes.map((t) => t.typeId),
      },
    };
  });
}

/**
 * HubSpot property → canonical field descriptor for schema sync. Mirrors
 * the SFDC shape so FieldDefinition upserts don't care which provider
 * described the field.
 *
 * `isRequired` is not on `HubSpotProperty` directly — HubSpot exposes it
 * via a separate \`modificationMetadata\` field not modeled yet; leaving
 * required=false is safe (validation happens at the provider boundary).
 */
export function toCrmFieldDescriptor(
  prop: HubSpotProperty,
): CrmFieldDescriptor {
  return {
    key: prop.name,
    label: prop.label,
    type: prop.type,
    // HubSpot doesn't distinguish "custom" in the object response body.
    // Convention: HubSpot-defined properties use a `hs_` prefix; treat
    // everything else as custom so EAV picks them up.
    isCustom: !prop.name.startsWith('hs_') && !['name', 'domain', 'firstname', 'lastname', 'email', 'dealname', 'dealstage', 'pipeline', 'amount', 'closedate'].includes(prop.name),
    isRequired: false,
    isPicklist: prop.fieldType === 'select' || prop.fieldType === 'radio' || prop.fieldType === 'checkbox',
  };
}
