import type { CanonicalStageState } from '@integrations/ports/crm-types';

/**
 * Canonical pipeline — container for ordered stages (ADR-2).
 */
export interface CanonicalPipeline {
  externalId: string;
  name: string;
  isDefault: boolean;
  displayOrder: number;
}

/**
 * Canonical stage — a pipeline position with a grounded canonical state (ADR-2, ADR-7).
 *
 * Many-to-one mapping: the provider's exact `name` is preserved for UI; our
 * `canonicalState` is used for analytics, AI, and cross-CRM comparison.
 * `displayOrder` is load-bearing — forward vs. regression is a Jolt Effect signal.
 */
export interface CanonicalStage {
  externalId: string;
  name: string;
  canonicalState: CanonicalStageState;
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
 * Record types can restrict picklist values per field — when a recordTypeExternalId
 * is supplied to `describePicklists`, only values valid for that record type
 * are returned.
 */
export type CrmPicklistValues = Record<
  string,
  { value: string; label: string; isDefault: boolean; isActive: boolean }[]
>;
