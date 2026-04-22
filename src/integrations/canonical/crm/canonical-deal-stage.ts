/**
 * Canonical pipeline + stage types (ADR-2, ADR-7).
 *
 * ─────────────────────────────────────────────────────────────────────────
 *  Stage vs. State — read this before touching any CRM sync code.
 * ─────────────────────────────────────────────────────────────────────────
 *
 *   STAGE  =  the CRM's own label for a pipeline position. Provider
 *             vocabulary. Many of them. Different per org + pipeline.
 *             `CanonicalDealStage` (this file).
 *
 *   STATE  =  Dealbrain's 6-bucket universal classification.
 *             `DealState` (in canonical-deal-state.ts).
 *
 *   Each `CanonicalDealStage.dealState` points at one of the 6
 *   states. Many stages → one state.
 *
 * ─────────────────────────────────────────────────────────────────────────
 */
import type { DealState } from '@domain/crm/deal-state';

/**
 * Canonical pipeline — container for an ordered set of `CanonicalDealStage`s.
 */
export interface CanonicalPipeline {
  externalId: string;
  name: string;
  isDefault: boolean;
  displayOrder: number;
}

/**
 * Canonical deal stage — a pipeline position imported from a CRM, classified
 * into one of our 6 canonical deal states.
 *
 * Many-to-one mapping: the provider's exact `name` is preserved for UI
 * display; `canonicalState` is used for analytics, AI, and cross-CRM
 * comparison. `displayOrder` is load-bearing — forward vs. regression is a
 * Jolt Effect signal.
 */
export interface CanonicalDealStage {
  externalId: string;
  name: string;
  dealState: DealState;
  pipelineExternalId: string;
  displayOrder: number;
  isClosed: boolean;
  isWon: boolean;
  probability: number | null;
}

/**
 * Canonical record type — e.g. Salesforce RecordType, HubSpot pipeline variant.
 */
export interface CanonicalRecordType {
  externalId: string;
  name: string;
  isActive: boolean;
  isDefault: boolean;
}

/**
 * Field descriptor returned by `describeEntity` — drives FieldDefinition sync.
 */
export interface CrmFieldDescriptor {
  key: string;
  label: string;
  type: string;
  isCustom: boolean;
  isRequired: boolean;
  isPicklist: boolean;
  referenceTo?: string[];
}

/**
 * Picklist values, keyed by field name.
 *
 * Record types can restrict picklist values per field — when a `recordTypeExternalId`
 * is supplied to `describePicklists`, only values valid for that record type
 * are returned.
 */
export type CrmPicklistValues = Record<
  string,
  { value: string; label: string; isDefault: boolean; isActive: boolean }[]
>;
