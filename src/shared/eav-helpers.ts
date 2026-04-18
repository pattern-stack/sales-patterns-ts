/**
 * EAV helpers
 *
 * Small, pure utilities used by services that dual-write to
 * `field_values` alongside their own table.
 *
 * - `toEavRows` builds `field_values` insert rows from a flat
 *   `{ key: value }` bag, resolving `fieldDefinitionId` via a caller-supplied
 *   map. Callers own the field_definitions lookup/cache.
 * - `mergeEavRows` inverts: given EAV rows joined (or paired) with their
 *   field_definitions, collapses them into a flat `{ key: value }` bag.
 *
 * Both are deliberately sync + allocation-light. They do not touch the DB.
 */
import type { FieldDefinition } from '../modules/field_definitions/field_definition.entity';
import type { FieldValue, FieldValueInsert } from '../modules/field_values/field_value.entity';

/**
 * Map of field key -> field_definitions.id, scoped to a single entityType.
 * Callers typically load once per sync batch and pass in.
 */
export type FieldDefinitionIdMap = ReadonlyMap<string, string>;

/**
 * Build `field_values` insert rows from a flat field bag. Keys present in
 * `fields` but missing from `fieldDefIds` are skipped — caller is expected
 * to ensure the definitions exist (first cut; auto-create is a later step).
 *
 * Returned rows are ready for `upsertMany` on a MetadataEntityRepository,
 * typically with conflict target
 * `(entity_id, entity_type, field_definition_id)` — defined by caller.
 */
export function toEavRows(
  entityId: string,
  entityType: string,
  userId: string,
  fields: Record<string, unknown>,
  fieldDefIds: FieldDefinitionIdMap,
): FieldValueInsert[] {
  const rows: FieldValueInsert[] = [];
  for (const [key, value] of Object.entries(fields)) {
    const fieldDefinitionId = fieldDefIds.get(key);
    if (!fieldDefinitionId) continue;
    rows.push({
      entityId,
      entityType,
      userId,
      fieldDefinitionId,
      value: value as FieldValueInsert['value'],
    });
  }
  return rows;
}

/**
 * Collapse EAV rows back into a flat `{ key: value }` bag.
 *
 * Accepts either:
 *   - rows already joined with their definition (each row carrying a `key`), or
 *   - bare `FieldValue` rows plus a separate `id -> FieldDefinition` map.
 *
 * Later rows win if the same key appears more than once. Call with
 * temporal filtering already applied (e.g. `validTo IS NULL`) — this
 * function does not interpret `validFrom`/`validTo`.
 */
export function mergeEavRows(
  rows: FieldValue[],
  defsById: ReadonlyMap<string, Pick<FieldDefinition, 'key'>>,
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const row of rows) {
    if (!row.fieldDefinitionId) continue;
    const def = defsById.get(row.fieldDefinitionId);
    if (!def) continue;
    out[def.key] = row.value;
  }
  return out;
}
