import type {
  CanonicalPipeline,
  CanonicalRecordType,
  CanonicalStage,
  CrmFieldDescriptor,
  CrmPicklistValues,
} from '@integrations/canonical/crm';
import type { CrmEntityType } from '@integrations/ports/crm-types';
import { suggestCanonicalState } from '@integrations/adapters/crm';

/**
 * Narrow ports SyncCrmSchemaUseCase composes. B7 adapts from the real
 * FieldDefinitionService / PipelineService / StageService / RecordTypeService
 * to these shapes so the use case stays testable.
 */

export interface FieldDefinitionUpsertInput {
  userId: string;
  entityType: CrmEntityType;
  provider: string;
  key: string;
  label: string;
  dataType: FieldDataType;
  isRequired: boolean;
  isCustom: boolean;
  picklistValues: Array<{
    value: string;
    label: string;
    isDefault: boolean;
    isActive: boolean;
  }> | null;
}

export type FieldDataType =
  | 'string'
  | 'integer'
  | 'decimal'
  | 'boolean'
  | 'date'
  | 'datetime'
  | 'json'
  | 'reference'
  | 'picklist'
  | 'multipicklist';

export interface FieldDefinitionSyncPort {
  upsertByProviderKey(input: FieldDefinitionUpsertInput): Promise<void>;
}

export interface PipelineSyncPort {
  upsertByExternalId(input: {
    userId: string;
    provider: string;
    externalId: string;
    name: string;
    isDefault: boolean;
    displayOrder: number;
  }): Promise<{ id: string }>;
}

export interface StageSyncPort {
  upsertByExternalId(input: {
    userId: string;
    pipelineId: string;
    externalId: string;
    name: string;
    canonicalState: string | null;
    displayOrder: number;
    isClosed: boolean;
    isWon: boolean;
    probability: number | null;
  }): Promise<void>;
}

export interface RecordTypeSyncPort {
  upsertByExternalId(input: {
    userId: string;
    provider: string;
    entityType: CrmEntityType;
    externalId: string;
    name: string;
  }): Promise<void>;
}

/**
 * Adapter field-descriptor types → FieldDefinition data_type enum.
 *
 * The adapter emits provider-flavored type strings (SFDC's `picklist`,
 * `datetime`, `reference`, …). We map to our canonical set; unknown types
 * fall back to `string`.
 */
export function mapFieldDataType(adapterType: string): FieldDataType {
  const t = adapterType.toLowerCase();
  if (t === 'boolean') return 'boolean';
  if (t === 'int' || t === 'integer') return 'integer';
  if (t === 'double' || t === 'decimal' || t === 'currency' || t === 'percent') {
    return 'decimal';
  }
  if (t === 'date') return 'date';
  if (t === 'datetime' || t === 'time') return 'datetime';
  if (t === 'picklist') return 'picklist';
  if (t === 'multipicklist') return 'multipicklist';
  if (t === 'reference') return 'reference';
  if (t === 'json' || t === 'object') return 'json';
  return 'string';
}

/** Convert a CrmFieldDescriptor + per-field picklist values into an upsert row. */
export function descriptorToFieldDefinition(
  userId: string,
  provider: string,
  entityType: CrmEntityType,
  descriptor: CrmFieldDescriptor,
  picklists: CrmPicklistValues,
): FieldDefinitionUpsertInput {
  const picklistValues = descriptor.isPicklist
    ? picklists[descriptor.key] ?? null
    : null;
  return {
    userId,
    entityType,
    provider,
    key: descriptor.key,
    label: descriptor.label,
    dataType: mapFieldDataType(descriptor.type),
    isRequired: descriptor.isRequired,
    isCustom: descriptor.isCustom,
    picklistValues,
  };
}

/**
 * Re-export the stage-classification heuristic so the use case can map
 * adapter stages → canonical_state without taking a direct dep on the
 * adapter module (the helper is pure + already tested in B3).
 */
export { suggestCanonicalState };

/** Pipeline / stage / record-type rows as returned by the adapter. */
export type { CanonicalPipeline, CanonicalStage, CanonicalRecordType };
