# Hand-Extended Generated Files

Files that codegen produces but humans have intentionally extended. Regeneration must NOT clobber them — preserve on regen.

Each entry must carry a `HAND-EXTENDED GENERATED FILE` banner at the top that points back here.

## Registry

| Path | Extension | Rationale |
| --- | --- | --- |
| `src/modules/field_values/field_value.service.ts` | `upsertFieldsTransactional`, `findMergedByEntity` + `FieldDefinitionRepository` constructor injection | Compound EAV read/write that owns the FieldDefinition key<->id resolution so callers inject only `FieldValueService`. See task #14 (A0.5). |
| `src/modules/field_values/field_value.entity.ts` | Composite `uniqueIndex('field_values_entity_type_entity_id_field_def_id_uq')` on `(entity_type, entity_id, field_definition_id)` | Backs `FieldValueRepository.upsertCurrentValues` current-cell upsert. Codegen YAML does not yet express composite uniqueness. See task #15 (A0.6). |
| `src/modules/field_values/field_value.repository.ts` | `upsertCurrentValues(rows, tx?)` targeting the composite unique | Correct conflict target for the EAV current-cell write path; generic `upsertMany` only accepts a single-column target. See task #15 (A0.6). |
| `src/modules/field_values/field_values.module.ts` | `FieldDefinitionsModule` added to `imports` | Required so the extended `FieldValueService` can resolve `FieldDefinitionRepository` via DI. See task #14 (A0.5). |
| `src/modules/field_definitions/field_definitions.module.ts` | `FieldDefinitionRepository` added to `exports` (alongside the service) | Paired with the FieldValuesModule import — lets the EAV subsystem cross the module boundary via normal DI instead of duplicating provider registration. See task #14 (A0.5). |

## Regeneration rule

When `just gen field_value` (or equivalent) would overwrite a file in this registry:
1. Regenerate to a scratch location.
2. Diff against the preserved version.
3. Port any structural updates (base-class moves, import path shifts) but keep the hand extensions.
4. Update this registry if the surface area changes.
