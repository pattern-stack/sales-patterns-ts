# Hand-Extended Generated Files

Files that codegen produces but humans have intentionally extended. Regeneration must NOT clobber them — preserve on regen.

Each entry must carry a `HAND-EXTENDED GENERATED FILE` banner at the top that points back here.

## Registry

| Path | Extension | Rationale |
| --- | --- | --- |
| `src/modules/field_values/field_value.service.ts` | `upsertFieldsTransactional`, `findMergedByEntity` + `FieldDefinitionRepository` constructor injection | Compound EAV read/write that owns the FieldDefinition key<->id resolution so callers inject only `FieldValueService`. See task #14 (A0.5). |

## Regeneration rule

When `just gen field_value` (or equivalent) would overwrite a file in this registry:
1. Regenerate to a scratch location.
2. Diff against the preserved version.
3. Port any structural updates (base-class moves, import path shifts) but keep the hand extensions.
4. Update this registry if the surface area changes.
