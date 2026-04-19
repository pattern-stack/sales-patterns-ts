# Smoke Test Findings — 2026-04-19

Running list of defects and gaps found smoke-testing v2 (generated surface + CRM
sync). To be triaged and fixed after the smoke pass completes.

Legend:
- **Upstream** — fix belongs in codegen-patterns templates
- **Local** — fix belongs in this project
- **Status** — open / in-pr / patched-local / done

---

## Generated surface (REST API)

**D1 — Soft-delete filter missing on read/search paths.** After DELETE,
GET `/opportunities/:id` returns 200 with `deletedAt` set; search includes
soft-deleted rows. Upstream → PR [#57][pr57]. Status: open (PR in review — the
commit landed is a regression test; triage found this was already fixed by
upstream #54).

**D2 — `GET /:id` with unknown UUID returns 200 empty body, not 404.**
Generated read use case returned `undefined`. Upstream → PR [#57][pr57]. Status:
in-pr.

**D3 — Invalid UUID in path param → 500.** No `ParseUUIDPipe` on generated
controllers. Upstream → PR [#57][pr57]. Status: in-pr.

**D4 / D5 — Zod DTOs not enforced on generated controllers.** Missing required
fields or wrong types → 500 (DB NOT NULL violation) instead of 422. Junction
hand-controller had its own `parseOrThrow` wrapper that did validate — hence the
asymmetry. Upstream → PR [#57][pr57] (vendored `ZodValidationPipe` via
`init-scaffold.ts`). Status: in-pr.

**D6 — EAV write with unknown field key → 500.** `FieldValueService`
throws plain `Error` on missing `field_definitions` row. Should be
`BadRequestException({ unknownFields })`. Local. Status: open.
Location: `src/modules/field_values/field_value.service.ts:75`.

**D7 — Opportunity-contact junction has dual controllers.** GETs at
`/opportunity_contacts` (underscore, generated) AND writes at
`/opportunity-contacts` (hyphen, hand-written). `app.module.ts` imports both.
Local. Status: open. Fix: drop the generated module from the barrel (or exclude
junctions from `GENERATED_MODULES`).

**D8 — OpenAPI `/docs-json` emits 0 component schemas.** Zod DTOs aren't wired
to `@nestjs/swagger` — paths only, no request/response shapes. Upstream —
deferred from PR [#57][pr57] (requires `zod-to-openapi` integration across
DTO + controller templates + a runtime registry; comfortably >200 LOC).
Status: open, tracked as follow-up issue.

---

## CRM sync engine

**D9 — Entity sync uses a hardcoded canonical field set; fails on any org
without an optional column.** `SALESFORCE_CORE_FIELDS` lists `RecordTypeId`
on `Opportunity`; Developer Edition orgs without RecordTypes enabled return
`INVALID_FIELD`. The adapter already implements `describeEntity()` and the
`SyncCrmSchemaUseCase` already persists describe output into
`field_definitions` — but the entity sync ignores both and ships SOQL against
the hardcoded list. **Durable fix:** schema-sync-first orchestration; entity
sync builds SOQL from the persisted `field_definitions`. This also resolves
D6 (EAV writes against keys the org actually has). Local (needs design —
wrap with a `fieldCatalogService.resolveCoreFields(integrationId, entityType)`
and compose schema+entity in a parent use case). Status: quick-patched (dropped
`RecordTypeId` from `SALESFORCE_CORE_FIELDS`); durable fix pending.
Location: `src/modules/crm/adapters/salesforce-field-sets.ts`,
`src/modules/crm/use-cases/sync-crm-entities.use-case.ts`,
`src/modules/crm/use-cases/sync-crm-schema.use-case.ts`.

**D10 — Canonical stage mapping not populated.** Every synced opportunity has
`stage_name` set ("Closed Won", "Needs Analysis", etc.) but `canonical_state`
is NULL. Per ADR-2 the 6-state canonical taxonomy (qualifying → closed_lost)
should be derived from `stage_name` via the adapter's stage mapping. Check
`salesforce-mapper.ts` stage-mapping logic — looks like it's either missing or
not being invoked in the sync persist path. Local. Status: open.

**D11 — Account core fields too narrow.** Synced accounts have empty
`industry`, `website`, etc. because those columns aren't in
`SALESFORCE_CORE_FIELDS.account`. Same root cause as D9 — fixing via
schema-sync-first inventory resolves this: describe returns `Industry`,
`Website`, `Phone`, `BillingCountry`, etc. and entity sync pulls them into
either core columns (when the canonical model has the property) or the
`fields` bag (custom). Local. Status: open (rolls up into D9).

**D12 — Junction `opportunity_contacts` synced but `external_id` is NULL
on every row.** 23 rows in DB (6 seed + 17 synced), 0 have external_id
populated. Look at `syncOpportunityContacts` in `sync-crm-entities.use-case.ts`
and the canonical association mapping — external_id should come from the
SFDC `OpportunityContactRole.Id`. Local. Status: open.

**D14 — Sync emits no diff / change-tracking.** Every sync upserts rows
silently; old values are overwritten with no record of what changed. `counts`
output shows "opportunity: 158 seen" but nothing about which rows had field
deltas. V1 had `sync_runs` / `sync_run_items` / `sync_cdc_events` tables; v2
doesn't. **Durable fix:** YAML-defined `sync_run` + `sync_run_item` entities;
the entity-sync use case diffs new-vs-existing before upsert and writes
`sync_run_item` rows with `changed_fields` jsonb. The existing
`StubLoopbackFingerprintStore` primitive is adjacent — fingerprints already
encode "has this record changed." Local. Status: open. Two-phase: (a) smoke
script can diff and print inline (~50 LOC, no persistence); (b) full
persistent audit tables.

**D13 — Custom fields not populated via EAV.** `field_values` grew by 2 (9 vs
7 seed), which is far less than expected given a real org with custom fields.
Root cause: `SyncCrmSchemaUseCase` was not run before the entity sync, so
`field_definitions` has no org-specific rows, so `upsertFieldsTransactional`
silently drops (or throws, depending on path) for every custom key. Resolves
when D9 is fixed (schema-sync-first). Local. Status: open (rolls up into D9).

---

[pr57]: https://github.com/pattern-stack/codegen-patterns/pull/57
