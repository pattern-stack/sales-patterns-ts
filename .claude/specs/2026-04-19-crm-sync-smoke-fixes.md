# CRM Sync Smoke Fixes — D6, D9 (partial), D10, D12, D14-light

**Date:** 2026-04-19
**Status:** Draft
**Scope:** Surgical fixes to the Phase 1 sync engine (`ExecuteSyncUseCase` + sinks) and EAV service to unblock informative live testing. Does **not** tackle D9's "schema-sync-first orchestration" — only the narrow slice of D9 that re-enables EAV dual-write in sinks, guarded by a presence check against `field_definitions`.

## What we're building

Five independent fixes surfaced by `docs/smoke-test-findings.md`. Each is bounded; no cross-cutting refactor.

| ID | Problem | Fix |
|----|---------|-----|
| D14-light | Smoke script prints counts but not *what changed* | Smoke script queries `sync_run_items` for the run and prints operation histogram + sample of `changed_fields` |
| D10 | `opportunities.canonical_state` NULL on every synced row | `OpportunitySyncSink` populates `canonicalState` via `suggestCanonicalState(stageName, isClosed, isWon)` |
| D9 (narrow) | Sinks explicitly disable EAV dual-write pending schema-sync-first | Re-enable EAV write in sinks, filtered to keys that have a matching `field_definitions` row. Widens `SALESFORCE_CORE_FIELDS.account` so common native columns (Industry/Phone/BillingCountry) land in the canonical `fields` bag. |
| D12 | `opportunity_contacts.external_id` NULL on all junction rows | Thread `externalId` from `CanonicalAssociation` through `createOpportunityContactAssociationSyncPort.upsert` into `OpportunityContactService.create` |
| D6 | `FieldValueService.upsertFieldsTransactional` throws plain `Error` on unknown keys → 500 | Throw `BadRequestException({ unknownFields })` instead |

## Why these five together

They share a single smoke loop (`scripts/sync-now.ts`). Shipping them as one drop means one `bun scripts/sync-now.ts` afterwards verifies the whole set against the sandbox. Each fix is ≤50 LOC; combined spec is still smaller than any one of the Stack B branches.

## Non-goals

- Schema-sync-first orchestration (D9 durable fix). Deferred — belongs in a follow-up spec because it requires a parent use case composing `SyncCrmSchemaUseCase` → entity sync and per-integration field catalog caching.
- Real SFDC sandbox E2E test in CI. Tracked in `docs/post-crm-sync-followups.md`.
- Fixes against the **legacy** `SyncCrmEntitiesUseCase`. That path is being phased out; all new work targets the Phase 1 sync engine.

---

## Implementation

### Fix 1 — D6: `BadRequestException` on unknown EAV keys

**File:** `src/modules/field_values/field_value.service.ts`

At `upsertFieldsTransactional`, line 75 currently throws:

```ts
throw new Error(
  `upsertFieldsTransactional: no field_definitions for keys [${missing.join(', ')}] on ${entityType} (user=${userId})`,
);
```

Replace with:

```ts
throw new BadRequestException({
  error: 'unknown_field_keys',
  message: `No field_definitions for keys on ${entityType}`,
  unknownFields: missing,
  entityType,
});
```

Extend the existing `@nestjs/common` import line (currently `import { Injectable, Inject, Optional } from '@nestjs/common';`) to add `BadRequestException`. Do NOT add a second import statement. Preserve the `HAND-EXTENDED GENERATED FILE` banner. Update `docs/hand-extended-generated-files.md` if the registry line's rationale changes — it doesn't; the extension scope is the same.

**Test:** `src/modules/field_values/__tests__/field-value.service.test.ts` — add a case that calls `upsertFieldsTransactional` with an unknown key, asserts `BadRequestException` is thrown with `unknownFields: [key]` in the response body. If that test file doesn't exist yet, create it with minimal DI stubs.

### Fix 2 — D10: Populate `canonical_state` in opportunity sink

**File:** `src/modules/crm/sync/sinks/opportunity-sync.sink.ts`

Import:

```ts
import { suggestCanonicalState } from '../../adapters/salesforce-mapper';
```

In `upsertByExternalId`, add to the `write` object:

```ts
const canonicalState =
  record.stage !== null
    ? suggestCanonicalState(record.stage, record.isClosed, record.isWon)
    : null;

const write: Partial<Opportunity> = {
  // ...existing fields
  stageName: record.stage,
  canonicalState,
  // ...
};
```

`suggestCanonicalState` returns `CanonicalStageState` (string-literal union); `opportunities.canonical_state` is `text` → `string | null` in TS. Assignment is covariant-safe — no cast needed. Do NOT touch `localToCanonical`: `CanonicalOpportunity` has no `canonicalState` property (it's a local DB column, not a canonical model field).

**Test:** `src/modules/crm/sync/sinks/__tests__/opportunity-sync.sink.test.ts` — if it exists, add a case asserting the `write` call includes `canonicalState: 'developing'` for a `stage: 'Discovery'` input, `'closed_won'` for `isClosed/isWon` true, `null` when stage is null. If it doesn't exist, add a minimal test with mocked `OpportunityService` / `OpportunityRepository` / `AccountRepository` / `DRIZZLE`.

### Fix 3 — D9 (narrow): Re-enable EAV dual-write in sinks

**Files:**
- `src/modules/crm/sync/sinks/opportunity-sync.sink.ts`
- `src/modules/crm/sync/sinks/account-sync.sink.ts`
- `src/modules/crm/sync/sinks/contact-sync.sink.ts`

Each sink gains two injected deps:

```ts
constructor(
  // ...existing
  private readonly fieldValues: FieldValueService,
  private readonly fieldDefRepo: FieldDefinitionRepository,
  @Inject(DRIZZLE) private readonly db: DrizzleDB,
) {}
```

Inside `upsertByExternalId`, after the entity upsert inside the transaction, call:

```ts
const filtered = await this.filterKnownFields(userId, ENTITY_TYPE, record.fields);
if (Object.keys(filtered).length > 0) {
  await this.fieldValues.upsertFieldsTransactional(
    ENTITY_TYPE,
    saved.id,
    userId,
    filtered,
    tx as DrizzleTx,
  );
}
```

Where `filterKnownFields` is a private helper:

```ts
private async filterKnownFields(
  userId: string,
  entityType: 'opportunity' | 'account' | 'contact',
  fields: Record<string, unknown> | undefined,
): Promise<Record<string, unknown>> {
  if (!fields || Object.keys(fields).length === 0) return {};
  const defs = await this.fieldDefRepo.findByUserIdAndEntityType(userId, entityType);
  const known = new Set(defs.map((d) => d.key));
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(fields)) {
    if (known.has(k)) out[k] = v;
  }
  return out;
}
```

Delete the "Phase 1: skip EAV dual-write" comment and the commented-out re-enable hint. The equivalent filter logic in `src/modules/crm/wiring/entity-sync-ports.ts` (`createFieldValueSyncPort`) is now duplicated in the sinks but no longer used by the Phase 1 path — leave it in place; the legacy `SyncCrmEntitiesUseCase` still wires through it.

**Update `src/modules/crm/sync/crm-sync.module.ts`:** `FieldValuesModule` imports `FieldDefinitionsModule` but does NOT re-export it (NestJS modules do not transitively expose imported providers). Add `FieldDefinitionsModule` to `CrmSyncModule.imports` so sinks can inject `FieldDefinitionRepository` directly. `FieldDefinitionsModule` already exports the repo per `docs/hand-extended-generated-files.md`.

**Test:** For each sink's test file (create if missing), add a case:
- Given two fields in `record.fields`, one with a matching `field_definitions` row, one without
- Assert the sink calls `fieldValues.upsertFieldsTransactional` with only the known-key subset
- Assert it does NOT call `upsertFieldsTransactional` when no keys match

### Fix 4 — D9 (narrow cont'd) + D11: Widen `SALESFORCE_CORE_FIELDS.account`

**File:** `src/modules/crm/adapters/salesforce-field-sets.ts`

Expand `account`:

```ts
account: [
  'Id',
  'Name',
  'Website',
  'Industry',
  'Phone',
  'BillingStreet',
  'BillingCity',
  'BillingState',
  'BillingPostalCode',
  'BillingCountry',
  'ParentId',
  'LastModifiedDate',
  'SystemModstamp',
],
```

These flow into the canonical `fields` bag via `pickFields` in `salesforce-mapper.ts`. They only land in EAV for orgs whose schema sync has populated `field_definitions` for them — consistent with Fix 3's filter. No canonical-model type change; `CanonicalAccount` still carries only `name`, `website`, `parentAccountExternalId`.

**Test:** existing adapter tests under `src/modules/crm/adapters/__tests__/`. Widen the Account fixture used in `salesforce-crm.adapter.test.ts` / `salesforce-mapper.test.ts` to include Industry/Phone and assert they survive in the canonical `fields` bag.

### Fix 5 — D12: Propagate junction `externalId`

**File A:** `src/modules/crm/use-cases/sync-crm-entities.contracts.ts`

Extend `OpportunityContactAssociationSyncPort.upsert` input to carry `externalId`:

```ts
export interface OpportunityContactAssociationSyncPort {
  upsert(input: {
    userId: string;
    opportunityExternalId: string;
    contactExternalId: string;
    role: string | null;
    isPrimary: boolean;
    externalId: string | null; // NEW — from CanonicalAssociation.externalId
  }): Promise<void>;
}
```

**File B:** `src/modules/crm/wiring/association-sync-port.ts`

Pass `externalId` to `service.create`:

```ts
await service.create({
  opportunityId: opp.id,
  contactId: contact.id,
  type,
  isPrimary: input.isPrimary,
  externalId: input.externalId, // NEW
});
```

**File C:** `src/modules/crm/use-cases/sync-crm-entities.use-case.ts`

In `syncOpportunityContacts`, pass `externalId: record.externalId` to `opportunityContacts.upsert`. The canonical association already carries it (`salesforce-mapper.ts:130`).

**File D:** check `OpportunityContactService.create` accepts `externalId`. The service extends `BaseService.create(Partial<Entity>)`; the entity has `externalId: text('external_id')`. No code change needed; the pass-through works.

**Test:** `src/modules/crm/wiring/__tests__/association-sync-port.test.ts` (create if missing) — assert the service `create` call receives `externalId: 'OCR-123'` when the input includes it.

**Also update the existing legacy test** `src/modules/crm/use-cases/__tests__/sync-crm-entities.use-case.test.ts` — the test fixture at ~line 76 already declares `externalId: 'r1'` on the canonical association; add an assertion on the `opportunityContacts.upsert` mock call that it received `externalId: 'r1'` (locks in the fix).

### Fix 6 — D14-light: Print sync_run_items summary from smoke script

**File:** `scripts/sync-now.ts`

After each `orchestrator.execute(...)` call, query `sync_run_items` for the run and print a compact summary.

Add:

```ts
import { SyncRunItemRepository } from '../src/modules/sync_run_items/sync_run_item.repository';
```

Add to `runDomain` after `console.log(\`  counts: ...\`)`:

```ts
const itemRepo = app.get(SyncRunItemRepository);
const items = await itemRepo.findBySyncRunId(result.runId);
if (items.length === 0) return;

const byOp = new Map<string, number>();
for (const it of items) byOp.set(it.operation, (byOp.get(it.operation) ?? 0) + 1);
const opLine = Array.from(byOp.entries())
  .map(([op, n]) => `${op}=${n}`)
  .join(' ');
console.log(`  items: ${opLine}`);

const samples = items
  .filter((it) => it.operation === 'created' || it.operation === 'updated')
  .slice(0, 3);
for (const s of samples) {
  const changed = s.changedFields as Record<string, unknown>;
  const keys = Object.keys(changed).slice(0, 5).join(', ') || '—';
  console.log(`    ${s.operation} ${s.externalId} (${s.title ?? '—'}): ${keys}`);
}
```

No test — it's a dev script.

---

## Test & quality gates

Run in order after all edits:

```bash
pnpm run check                         # biome
bunx tsc --noEmit                      # types
pnpm test -- src/modules/crm/sync      # sinks
pnpm test -- src/modules/field_values  # D6
pnpm test -- src/modules/crm/wiring    # D12
pnpm test -- src/modules/crm/adapters  # D11
pnpm test                              # full suite (catches any regression)
```

All must pass.

## Manual verification after landing

Per `docs/b8-smoke-recipe.md` steps, with real SFDC creds:

1. Run schema sync first (seeds `field_definitions`).
2. `bun scripts/sync-now.ts` — expect the new `items:` line per domain with operation histogram + 3 sample rows.
3. `curl -s http://localhost:3000/opportunities | jq '.[0].canonical_state'` — expect non-null.
4. `curl -s http://localhost:3000/opportunities/<id>/with-fields | jq .fields` — expect populated for keys whose `field_definitions` rows exist.
5. DB check: `SELECT external_id FROM opportunity_contacts WHERE external_id IS NOT NULL LIMIT 5;` — expect OCR-ids.
6. Trigger a known EAV-write path with an unknown field key — expect HTTP 400 with `unknownFields` in the body (not 500).

## Files touched

- `src/modules/field_values/field_value.service.ts` (D6)
- `src/modules/crm/sync/sinks/opportunity-sync.sink.ts` (D10 + D9 narrow)
- `src/modules/crm/sync/sinks/account-sync.sink.ts` (D9 narrow)
- `src/modules/crm/sync/sinks/contact-sync.sink.ts` (D9 narrow)
- `src/modules/crm/sync/crm-sync.module.ts` (import FieldDefinitionsModule for Fix 3)
- `src/modules/crm/adapters/salesforce-field-sets.ts` (D11)
- `src/modules/crm/wiring/association-sync-port.ts` (D12)
- `src/modules/crm/use-cases/sync-crm-entities.use-case.ts` (D12 — legacy path)
- `src/modules/crm/use-cases/sync-crm-entities.contracts.ts` (D12 contract)
- `scripts/sync-now.ts` (D14-light)
- Tests as listed per fix.
