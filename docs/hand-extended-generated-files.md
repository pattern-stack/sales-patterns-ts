# Hand-Extended Generated Files

Files that codegen produces but humans have intentionally extended. Regeneration must NOT clobber them — preserve on regen.

Each entry must carry a `HAND-EXTENDED GENERATED FILE` banner at the top that points back here.

## Registry

| Path | Extension | Rationale |
| --- | --- | --- |
| `src/modules/field_values/field_value.service.ts` | `upsertFieldsTransactional`, `findMergedByEntity` + `FieldDefinitionRepository` constructor injection | Compound EAV read/write that owns the FieldDefinition key<->id resolution so callers inject only `FieldValueService`. See task #14 (A0.5). |
| `src/modules/field_values/field_value.entity.ts` | Composite `uniqueIndex('field_values_entity_type_entity_id_field_def_id_uq')` on `(entity_type, entity_id, field_definition_id)` | Backs `FieldValueRepository.upsertCurrentValues` current-cell upsert. Codegen YAML does not yet express composite uniqueness. See task #15 (A0.6). |
| `src/modules/field_values/field_value.repository.ts` | `upsertCurrentValues(rows, tx?)` targeting the composite unique | Correct conflict target for the EAV current-cell write path; generic `upsertMany` only accepts a single-column target. See task #15 (A0.6). |
| `src/modules/field_values/field_values.module.ts` | `FieldDefinitionsModule` added to `imports` + (OPENAPI-2) `OnModuleInit` + `registerSchema()` for Create/Update/Output DTOs | Required so the extended `FieldValueService` can resolve `FieldDefinitionRepository` via DI. See task #14 (A0.5). OPENAPI-2 ported in #28. |
| `src/modules/field_definitions/field_definitions.module.ts` | `FieldDefinitionRepository` added to `exports` (alongside the service) + (OPENAPI-2) `OnModuleInit` + `registerSchema()` | Paired with the FieldValuesModule import — lets the EAV subsystem cross the module boundary via normal DI instead of duplicating provider registration. See task #14 (A0.5). OPENAPI-2 ported in #28. |
| `src/modules/integrations/integration.service.ts` | `DecryptedIntegration` output type + `findByIdDecrypted` + `findByUserAndProviderDecrypted` + `encryptToken` helpers | Stack D / OAuth flow — auth strategies consume decrypted credentials via the service boundary. Codegen overwrite on regen clobbers Stack D wiring. |
| `src/modules/integrations/integration.repository.ts` | `findActiveByUser` (excludes soft-deleted, filters by provider) | Stack D — ConnectIntegrationUseCase uses this for the "does an active integration already exist" pre-check. |
| `src/modules/integrations/integrations.module.ts` | Providers + exports for `Connect/Disconnect/Refresh/ListUser` IntegrationUseCase quartet + (OPENAPI-2) `OnModuleInit` + `registerSchema()` | Stack D OAuth use-case surface; exports broader than ADR-002 service-only because CrmModule composes directly. Follow-up: route through service methods. OPENAPI-2 ported in #28. |
| `src/modules/opportunities/opportunities.module.ts`, `src/modules/accounts/accounts.module.ts`, `src/modules/contacts/contacts.module.ts`, `src/modules/opportunity_contacts/opportunity_contacts.module.ts` | Broader `exports` (repository + service, not service-only) + (OPENAPI-2 on first three) `OnModuleInit` + `registerSchema()` | CrmModule composes these repositories directly. Narrowing to service-only per ADR-002 requires refactoring CrmModule first (tracked in spec 2026-04-19-sync-engine-protocols.md Phase 1). OPENAPI-2 ported in #28. |
| `src/modules/field_definitions/field_definition.service.ts` | `findByUserIdAndEntityType(userId, entityType)` delegating to the repo method of the same name | CrmModule resolves custom field definitions by (user, entity type) when routing EAV writes. Loss on regen surfaces as a TS error in crm.module.ts. |
| `src/modules/accounts/account.entity.ts` | `AnyPgColumn` type annotation on the self-referential `parentAccountId.references()` callback | Drizzle self-referential FKs trigger TS7022/TS7024 circular inference without the annotation. Template currently emits the `.references()` without the return-type hint. |
| `src/modules/pipelines/pipelines.module.ts`, `src/modules/stages/stages.module.ts`, `src/modules/record_types/record_types.module.ts` | `PipelineRepository` / `StageRepository` / `RecordTypeRepository` added to `exports` (alongside the service) + (OPENAPI-2) `OnModuleInit` + `registerSchema()` for Create/Update/Output DTOs | `CrmModule`'s `SyncCrmSchemaUseCase` factory composes these repos via `createPipelineSyncPort` / `createStageSyncPort` / `createRecordTypeSyncPort`. Without the export, API boot fails with a Nest DI resolution error on `PipelineRepository`. Fixes sales-patterns-ts#23. Same long-term reconciliation with ADR-002 as the synced-entity modules above. OPENAPI-2 ported in #28. |
| `src/modules/sync_runs/sync_run.service.ts` | `protected override emitLifecycleEvents = false` | Audit/storage table for sync subsystem — lifecycle emission would publish ~100+ events per "no-op" sync. See spec/2026-04-25-converge-crm-sync-on-subsystem.md Step 0a (validator R1 F1). |
| `src/modules/sync_run_items/sync_run_item.service.ts` | `protected override emitLifecycleEvents = false` | Audit table — one event per item processed would defeat idempotent sync design. See spec/2026-04-25-converge-crm-sync-on-subsystem.md Step 0a. |
| `src/modules/sync_subscriptions/sync_subscription.service.ts` | `protected override emitLifecycleEvents = false` | Cursor-update table — high-volume per-field change events on every sync run would defeat idempotent sync design. See spec/2026-04-25-converge-crm-sync-on-subsystem.md Step 0a. |
| `src/modules/sync_run_items/sync_run_items.module.ts` | `SyncRunItemRepository` added to `exports` | Paired with the FieldDefinitionsModule precedent — CrmSyncOrchestrator reads sync_run_items back per run via the repo for per-record event emission (read-only). Without the export, AppModule boot fails with a Nest DI resolution error. See spec/2026-04-25-converge-crm-sync-on-subsystem.md Phase 2a. |

## Regeneration rule

When `just gen field_value` (or equivalent) would overwrite a file in this registry:
1. Regenerate to a scratch location.
2. Diff against the preserved version.
3. Port any structural updates (base-class moves, import path shifts) but keep the hand extensions.
4. Update this registry if the surface area changes.
