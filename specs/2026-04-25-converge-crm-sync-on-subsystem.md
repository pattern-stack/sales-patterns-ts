# Converge CRM sync onto the upstream sync subsystem

**Date:** 2026-04-25
**Status:** Draft + R1 amendments applied — pending R2 specifier+validator pass
**Author:** Claude (after live diagnosis session 2026-04-24)
**R1 amendments:** Claude (orchestrate session, 2026-04-25 — incorporates findings from specifier-r1 + validator-r1)
**Builds on:** `specs/2026-04-16-crm-sync-engine-overhaul.md` (the original CRM Sync Engine Overhaul)
**Related upstream:** `pattern-stack/codegen-patterns` epic #60 (sync subsystem Phase 1) — already extracted into `src/subsystems/sync/`

---

## TL;DR

`SyncCrmEntitiesUseCase` was hand-rolled as a CRM-specific orchestrator with bespoke ports. Codegen-patterns ships a generic sync subsystem (`ExecuteSyncUseCase<T>`, `IChangeSource<T>`, `ISyncSink<T>`, `ICursorStore`, `SyncRunRecorderService`) that already lives at `src/subsystems/sync/`. This spec converges the CRM module onto it.

The convergence eliminates **three concrete defects in one pass**:
1. **Cursors don't survive worker restarts** — bespoke `StubSyncSubscriptionStore` (in-memory `Map`) is wired instead of the shipped `PostgresCursorStore`.
2. **`sync_runs`/`sync_run_items` are zombie tables** — the production path (today's `SyncCrmEntitiesUseCase`) doesn't write them; only the dead, never-invoked legacy hookup with the `SyncRunRecorderService` does.
3. **Bespoke local diff helpers** in `src/modules/crm/use-cases/persistence-diff.ts` (shipped 2026-04-25 morning) duplicate the subsystem's `DeepEqualDiffer`.

It also stops the divergence from compounding: any future provider adapter (next: HubSpot CDC, Salesforce CDC, webhook receivers) can compose `ExecuteSyncUseCase<T>` instead of re-deriving an orchestrator.

The user-facing symptom that triggered this work — *"no-op sync emits ~80 events"* — was already fixed earlier on 2026-04-25 by the local persistence-diff change. This spec is the structural follow-up: same correctness, smaller surface area, no divergent ports.

---

## R1 design-loop resolutions (locked-in decisions)

The R1 specifier+validator pass surfaced 12 amendments. They are inlined into the relevant sections below; this list is the index for traceability.

| # | Decision | Source | Where it lands |
|---|---|---|---|
| 1 | **EAV diff: Option A.** Implement `CrmFieldDiffer<T>` that wraps `DeepEqualDiffer<T>` and additionally diffs the `fields` bag with the numeric-string-tolerant comparator lifted from today's `entity-sync-ports.ts:eavBagEquals`. Wire one instance per canonical entity in the orchestrator. Option B is rejected: the orchestrator-level differ returns `'noop'` and skips `upsertByExternalId` entirely when only EAV changed, so a sink-side check is unreachable. | spec D-1, val F1 implication | §Design §1 |
| 2 | **Audit-table emission suppression.** Hand-extend `sync_run.service.ts`, `sync_run_item.service.ts`, `sync_subscription.service.ts` to set `protected emitLifecycleEvents = false`. Without this, validator F1 estimates ~119 lifecycle events per "no-op" sync from these audit-table CRUD operations, blowing past AC#1. The `BaseService` flag exists for exactly this case. Track in `docs/hand-extended-generated-files.md`. | val F1 | §Goal state, new Step 0a, §Acceptance criteria |
| 3 | **Differ ignore list extension.** `pipelineExternalId`, `recordTypeExternalId`, and `providerMetadata` go into the CRM-specific `DeepEqualDifferOptions.ignore` per entity. Without this, the local sink projection's hardcoded `null` vs the adapter's `'default'`/string produces a non-noop diff every sync forever. (Spec's prior claim that `keysToCompare` skips keys absent on both sides is incorrect — it unions both sides.) | val F2, spec C-3 | §Design §1, §3 |
| 4 | **Sinks must populate `fields` bag.** Each sink's `findByExternalId` calls `FieldValueService.findMergedByEntity(entityType, localId)` and attaches to the canonical projection's `fields` key. Without this, the differ has nothing to compare against even with option A. The cross-domain read at the sink layer is allowed per ADR-004. | spec S-1 | §Design §1 |
| 5 | **Loopback regression mitigation: wrap, don't extend.** Subsystem `isLoopbackEcho` is presence-only-skip; legacy `isOwnEcho` was fingerprint-match-and-clear. Difference is a correctness regression (legitimate user edits within 60s TTL get suppressed; stored fingerprint never clears). Mitigation: `IChangeSource<T>` wrappers pre-filter records by fingerprint match before yielding to `ExecuteSyncUseCase`. The fingerprint store stays at the change-source layer, not the orchestrator's `loopback?` input. The subsystem's optional `loopback?` input remains unset for CRM. | val F3 | §Design §2, §6 |
| 6 | **`crm_entity_persisted` emission moves to orchestrator.** Orchestrator reads back non-noop `sync_run_items` after each `ExecuteSyncUseCase.execute` returns and emits `crm_entity_persisted` per `created`/`updated` item. Sinks do NOT receive `TypedEventBus`. Reasoning: threading `rootRunId` into `upsertByExternalId` would change the upstream `ISyncSink<T>` interface (forbidden), and the orchestrator already has both the runId and per-item metadata via the recorder. | spec S-4 | §Design §3 |
| 7 | **`SyncRunRecorderService` moved to subsystem.** Currently lives at `src/modules/crm/sync/orchestration/sync-run-recorder.service.ts` but the subsystem's `ExecuteSyncUseCase` imports it from the CRM module — backwards layer dependency. Move to `src/subsystems/sync/runtime/sync-run-recorder.service.ts` and update all imports as part of this work. | spec S-7 | §Migration plan Step 0b |
| 8 | **Subscription seeder: DB unique constraint + INSERT ... ON CONFLICT.** YAML's `unique: true` flag should already produce a constraint on `(integration_id, adapter, domain, external_ref)` — verify the migration is in place; if not, add one. Seeder uses `INSERT ... ON CONFLICT (...) DO NOTHING RETURNING *` (or catches unique-violation and re-reads). Read-then-write is not race-safe. | spec S-5/S-6 | §Design §4, §Migration plan |
| 9 | **Association post-pass extraction.** `syncOpportunityContacts` (`sync-crm-entities.use-case.ts:429-457`) is consumed by the orchestrator but slated for deletion when its parent file is. Extract into a standalone injectable `CrmAssociationPostPass` (or function) BEFORE deleting the use case. | spec X-1 | §Migration plan Step 4a |
| 10 | **Cursor shape per change source.** `Change<T>.cursor = { [watermarkField]: change.record.lastModifiedAt }` per record (monotonic — `ExecuteSyncUseCase` keeps the last yielded). The strategy types its internal cursor shape per `change-source.ts:19-26`. Drop the compound `CrmSyncCursor` shape (`{opportunity: ISO, account: ISO, ...}`) — the new design uses one subscription per entity type, scoped via `subscription.domain`. | spec S-2 | §Design §2, §Migration plan Step 10 |
| 11 | **Restart-survival proof: cursor pre/post SQL capture.** AC#2 procedurally specifies: capture cursor values before restart, restart `worker-user` only (`pts services restart worker-user` or equivalent process-kill), capture cursor values after restart (must match), then run sync, capture event count, capture cursor values again (advanced or unchanged depending on adapter response). | val E4 | §Acceptance criteria, §Migration plan Step 7 |
| 12 | **Required PR-description evidence checklist.** The validator's E5 list (10 captures: 2 sync jq outputs, 3 SQL snapshots, restart proofs, real-change cascade) is now the explicit evidence requirement for builder. | val E5 | §Acceptance criteria |

Pending the R2 review: integration test (T1), pre-state baseline capture (Step 0), poll-instead-of-sleep (E1), jq predicates (E2/E3).

---

## Context

### What works today (do not regress)

A previous session shipped (uncommitted at the time of this spec draft):

```
src/modules/crm/use-cases/persistence-diff.ts          (NEW)
src/modules/crm/use-cases/sync-crm-entities.contracts.ts   (widened port returns; FieldValue port returns boolean)
src/modules/crm/use-cases/sync-crm-entities.use-case.ts    (3 persistX methods compose column-diff + EAV-diff; classifyOperation gates emission)
src/modules/crm/wiring/entity-sync-ports.ts                (port impls return diffable subsets; FieldValue port pre-fetches merged bag and short-circuits with numeric-string-tolerant comparator)
src/modules/crm/use-cases/__tests__/sync-crm-entities.use-case.test.ts   (mock returns updated)
src/modules/crm/use-cases/__tests__/loopback-integration.test.ts          (mock returns updated)
```

Live verification confirmed: a true no-op sync went from **80 events → 2 events** (`crm_sync_started` + `crm_sync_completed`, both candidates for upstream `tier: audit` per codegen-patterns#219).

**The convergence in this spec must preserve that result.** The acceptance criteria below repeat the same live-validation procedure verbatim.

### What's broken today

| Concern | Today | Should be |
|---|---|---|
| Orchestrator | `SyncCrmEntitiesUseCase` (hand-rolled) | `ExecuteSyncUseCase<T>` from `src/subsystems/sync/runtime/` |
| Cursor port | bespoke `ISyncSubscriptionStore` keyed by `(integrationId, entityType)` | shipped `ICursorStore` keyed by `subscriptionId` |
| Cursor impl | `StubSyncSubscriptionStore` in-memory `Map` | shipped `PostgresCursorStore` (already in `src/subsystems/sync/backends/`) |
| Audit | none — `sync_runs` / `sync_run_items` only have rows from the dead `ExecuteSyncUseCase` legacy path | `SyncRunRecorderService` writes both per run |
| Per-record diff | local `persistence-diff.ts` | subsystem's `DeepEqualDiffer` |
| Per-provider entity fetch | direct adapter call inside use case | one `IChangeSource<T>` impl per provider × entity type |

### What codegen-patterns prescribes

From `/Users/dug/Projects/codegen-patterns/.claude/skills/sync/SKILL.md`:

> One orchestrator (`ExecuteSyncUseCase<T>`) runs every integration in the codebase. Per-provider code implements a single port — `IChangeSource<T>` — and per-entity code implements a single write surface — `ISyncSink<T>`. Everything else (cursor persistence, diffing, per-record audit, run lifecycle) is provided by the subsystem.

> Three detection modes (poll / CDC / webhook) converge on the same port; per-mode differences live in `Change<T>` metadata (`source`, `dedupKey`, `providerChangedFields`), not in separate ports.

The CRM module today violates this prescription. This spec brings it into compliance.

---

## Architectural anchors

These constrained the design. Honor them throughout implementation.

1. **ADR-13 revised** (`specs/2026-04-18-adr-13-14-eav-and-patterns.md`): EAV dual-write composes `EntityService` + `FieldValueService` inside one transaction. Belongs in a use case (or in this case, the `ISyncSink<T>` impl that owns the per-record write). Never on a service mixin or repo.
2. **ADR-003** (`/Users/dug/Projects/codegen-patterns/docs/adrs/ADR-003-service-vs-use-case-boundary.md`): services are pure-own-domain; cross-domain composition belongs in a use case (or use-case-adjacent infrastructure like a sink).
3. **ADR-004** (`/Users/dug/Projects/codegen-patterns/docs/adrs/ADR-004-cross-domain-access-rules.md`): cross-domain READS at service or use-case layer fine; cross-domain WRITES only via use case composing services in one tx.
4. **Build first, extract later** (`memory/feedback_build_first_extract_later.md`): don't add new abstractions to the upstream subsystem in this spec. Only consume what's already shipped. Provider-specific pieces can be extracted later if a third consumer (e.g. Pipedrive) appears.
5. **Codegen-generated services unmodified** unless explicitly hand-extended and tracked in `docs/hand-extended-generated-files.md`. **R1 amendment:** the three audit-table services (`sync_run`, `sync_run_item`, `sync_subscription`) ARE hand-extended in this spec — they set `protected emitLifecycleEvents = false` to suppress lifecycle emission on storage entities. This is the carve-out, not a precedent for ad-hoc service surgery.
6. **Don't trade correctness for cleanliness**: HubSpot's `GTE` since-cursor is at-least-once by design. Preserve it. Idempotency lives at the write layer, not by switching to `GT`.
7. **Events are the domain interface, not implementation detail**: the five typed CRM events (`crm_sync_started`, `crm_sync_completed`, `crm_sync_failed`, `crm_entity_persisted`, plus the BaseService lifecycle events `<entity>.updated`/`<entity>.field_changed`) have downstream consumers. They must continue to fire iff a real change happened. Do not suppress legitimate emissions. **R1 clarification:** the audit-table lifecycle events from `sync_run/sync_run_item/sync_subscription` services are NOT in this list — they are storage CRUD with no semantic consumer, and are deliberately suppressed (anchor 5 amendment).
8. **Hexagonal layering is unidirectional.** `src/subsystems/*` MUST NOT import from `src/modules/*`. The current import path `subsystems/sync/runtime/execute-sync.use-case.ts → modules/crm/sync/orchestration/sync-run-recorder.service.ts` is a layering bug we fix in this spec (R1 #7).

---

## Goal state

After this spec is implemented:

```
src/subsystems/sync/runtime/
  sync-run-recorder.service.ts                     [MOVED here from modules/crm/sync/orchestration/ — R1 #7]

src/modules/crm/sync/
  change-sources/
    hubspot-poll-account.change-source.ts         IChangeSource<CanonicalAccount> (loopback fingerprint pre-filter inside)
    hubspot-poll-contact.change-source.ts         IChangeSource<CanonicalContact>
    hubspot-poll-opportunity.change-source.ts     IChangeSource<CanonicalOpportunity>
    salesforce-poll-account.change-source.ts      IChangeSource<CanonicalAccount>     (analogous)
    salesforce-poll-contact.change-source.ts      IChangeSource<CanonicalContact>
    salesforce-poll-opportunity.change-source.ts  IChangeSource<CanonicalOpportunity>
  sinks/
    account.sink.ts                                ISyncSink<CanonicalAccount>; findByExternalId returns merged-fields canonical
    contact.sink.ts                                ISyncSink<CanonicalContact>
    opportunity.sink.ts                            ISyncSink<CanonicalOpportunity>
  diff/
    crm-field-differ.ts                            CrmFieldDiffer<T> wrapping DeepEqualDiffer, EAV-bag aware (R1 #1)
  orchestration/
    crm-sync.orchestrator.ts                       composes ExecuteSyncUseCase<T> per entity type, emits CRM lifecycle events,
                                                    reads back sync_run_items to emit crm_entity_persisted (R1 #6)
    crm-association-post-pass.ts                   extracted from SyncCrmEntitiesUseCase.syncOpportunityContacts (R1 #9)
    crm-subscription-seeder.ts                     ensures sync_subscriptions row exists per (integration, entityType);
                                                    INSERT … ON CONFLICT DO NOTHING (R1 #8)

# Hand-extended (banner + entry in docs/hand-extended-generated-files.md):
src/modules/sync_runs/sync_run.service.ts                emitLifecycleEvents = false (R1 #2)
src/modules/sync_run_items/sync_run_item.service.ts      emitLifecycleEvents = false (R1 #2)
src/modules/sync_subscriptions/sync_subscription.service.ts emitLifecycleEvents = false (R1 #2)
```

What gets **deleted**:

- `src/modules/crm/use-cases/sync-crm-entities.use-case.ts` (hand-rolled orchestrator)
- `src/modules/crm/use-cases/sync-crm-entities.contracts.ts` (bespoke ports — `OpportunitySyncPort`, `AccountSyncPort`, `ContactSyncPort`, `FieldValueSyncPort`, `OpportunityExistingRow` etc.)
- `src/modules/crm/use-cases/persistence-diff.ts` (replaced by subsystem `DeepEqualDiffer`)
- `src/modules/crm/wiring/entity-sync-ports.ts` (the `createOpportunitySyncPort`/`createAccountSyncPort`/`createContactSyncPort`/`createFieldValueSyncPort`/`createTransactionRunner` factories — sinks now own the composition directly)
- `src/modules/crm/subscriptions/sync-subscription.store.ts` (the `ISyncSubscriptionStore` + `StubSyncSubscriptionStore` interface and impl). The CLAUDE.md "What's Stubbed" entry for `StubSyncSubscriptionStore` becomes resolved.
- `src/modules/crm/use-cases/__tests__/sync-crm-entities.use-case.test.ts` (replaced by tests against the new orchestrator)
- `src/modules/crm/use-cases/__tests__/loopback-integration.test.ts` (replaced — loopback now lives at the change-source layer per R1 #5)
- `src/modules/crm/use-cases/__tests__/sync-crm-entities.e2e.test.ts` (env-gated by `CRM_E2E_DATABASE_URL`; rewritten as `crm-sync.orchestrator.e2e.test.ts` against the new path — see Test plan T1)
- `src/modules/crm/sync/orchestration/sync-run-recorder.service.ts` **MUST be moved** to `src/subsystems/sync/runtime/sync-run-recorder.service.ts` (R1 #7 — fixes the layering bug where subsystem imports from modules)

What gets **kept**:
- `src/modules/crm/use-cases/crm-sync.factory.ts` (still resolves per-integration adapter; now hands its outputs to the new orchestrator)
- `src/modules/crm/use-cases/trigger-crm-sync.use-case.ts` (still kicks off the job)
- `src/modules/crm/jobs/crm-sync.job.ts` (still calls factory.build → useCase.execute)
- `src/modules/crm/loopback/` (the fingerprint store + `isOwnEcho` helper — the new orchestrator passes the loopback store to `ExecuteSyncUseCase` via its existing optional `loopback` input)
- The HubSpot/Salesforce adapters under `src/integrations/adapters/crm/*` — unchanged. The new change sources WRAP the adapter's existing `sync()` method.
- `src/modules/crm/graph/crm-entity-graph.ts` + `topological-sort.ts` — still used by the new orchestrator to decide entity-type sequencing.
- `src/modules/crm/wiring/association-sync-port.ts` — opportunity_contact associations remain on the existing post-pass shape (associations don't fit `ISyncSink<T>` cleanly because they cross two entities; defer their refactor).

---

## Design — the pieces in detail

### 1. Sinks (`ISyncSink<T>`, one per canonical entity)

Three sinks, one each for `CanonicalAccount`, `CanonicalContact`, `CanonicalOpportunity`. Each sink:

- Speaks the canonical T externally — `findByExternalId` returns the canonical projection of the local row.
- **Populates the merged `fields` bag** (R1 #4): `findByExternalId` calls `FieldValueService.findMergedByEntity(entityType, localId)` and attaches to the canonical projection's `fields` key. Cross-domain read at the sink layer is allowed per ADR-004. Without this, the differ has nothing to compare for EAV.
- Composes the entity service + `FieldValueService` inside `db.transaction` (per ADR-13 revised) for `upsertByExternalId`.
- Resolves cross-entity FKs via repository lookups (e.g. `accountId` from `accountExternalId` via `AccountRepository.findByUserIdAndExternalId`). FK-resolution failures (parent not yet synced) → throw any `Error` subclass with descriptive message (e.g. `throw new Error("FK resolution failed: parent account ${externalId} not found")`). `ExecuteSyncUseCase` records the failure as `sync_run_item.status='failed'` per `execute-sync.use-case.ts:222-232` and continues. No need for a dedicated `FkResolutionError` class unless tests need to discriminate (R2 NEW-6).
- Stamps `userId` and `provider` from the inputs `ExecuteSyncUseCase` already passes through.
- Returns `{ id, saved: TCanonical }` — the canonical projection of the row AFTER the write commits.
- Sinks do NOT receive `TypedEventBus` (R1 #6) — `crm_entity_persisted` emission lives in the orchestrator, which reads back `sync_run_items` after `ExecuteSyncUseCase.execute` returns.

**The key behavioral requirement:** when `CrmFieldDiffer.diff()` returns `'noop'` (column-equal AND `fields`-bag-equal), `ExecuteSyncUseCase` skips `upsertByExternalId` entirely. Lifecycle events from `BaseService.update` therefore don't fire, AND no `sync_run_items` row with `operation='created'/'updated'` is created (only `operation='noop'`), AND the orchestrator's read-back doesn't emit `crm_entity_persisted`. This replaces the manual `classifyOperation` + emission gating in today's `SyncCrmEntitiesUseCase`.

**Canonical projection rules — the projection must NOT include keys that the differ would see as always-different.** Two columns suffer this today:

- `pipelineExternalId` — adapter sets `'default'` (HubSpot) or real id (SFDC); local row has no such column; projection hardcodes `null`. Diff sees `null` vs string → non-noop forever.
- `recordTypeExternalId` — same shape (HubSpot mapper sets `null`, SFDC mapper sets a string for orgs with record types).

**Spec correction (R1 #3):** `DeepEqualDiffer.keysToCompare` UNIONS keys from both sides — omitting from the projection does NOT skip comparison. The fix is the differ's ignore list. The CRM-specific `CrmFieldDiffer` adds these keys (and `providerMetadata`) to `DeepEqualDifferOptions.ignore`. Document in each sink that any non-storable column the adapter populates MUST be added to the differ's ignore set.

**EAV diffing — Option A locked in (R1 #1):** implement `CrmFieldDiffer<T>` (`src/modules/crm/sync/diff/crm-field-differ.ts`) that wraps `DeepEqualDiffer<T>`. Match the actual `IFieldDiffer<T>` protocol at `src/subsystems/sync/protocols/field-diff.ts:22`: `DiffResult = FieldDiff | "noop"` (NOT a tagged union — `FieldDiff` is `Record<string, { from: unknown; to: unknown }>`).

```ts
import type { IFieldDiffer, DiffResult, FieldDiff } from "@subsystems/sync";
import type { DeepEqualDiffer } from "@subsystems/sync";
import { eavBagEquals } from "./eav-equals";

export class CrmFieldDiffer<T extends Record<string, unknown> & { fields?: Record<string, unknown> }>
  implements IFieldDiffer<T>
{
  constructor(private readonly base: DeepEqualDiffer<T>) {}

  diff(existing: T | null, incoming: T, providerChangedFields?: string[]): DiffResult {
    const columnDiff = this.base.diff(existing, incoming, providerChangedFields);
    const existingFields = (existing?.fields ?? {}) as Record<string, unknown>;
    const incomingFields = (incoming.fields ?? {}) as Record<string, unknown>;
    const fieldsEqual = eavBagEquals(existingFields, incomingFields);

    if (columnDiff === "noop" && fieldsEqual) return "noop";

    const merged: FieldDiff = columnDiff === "noop" ? {} : { ...columnDiff };
    if (!fieldsEqual) {
      merged["fields"] = { from: existingFields, to: incomingFields };
    }
    return merged;
  }
}
```

Wire one differ instance per entity type via the orchestrator. Lift `eavBagEquals` from `entity-sync-ports.ts:184-201` to `src/modules/crm/sync/diff/eav-equals.ts`; existing call sites in `entity-sync-ports.ts` will be deleted with that file in step 11.

**Differ construction — augment, don't replace `DEFAULT_IGNORE` (R2 NEW-2):** the subsystem's `const DEFAULT_IGNORE` (`deep-equal-differ.ts:19-32`) already contains `id, createdAt, updatedAt, deletedAt, providerMetadata, providerMetadataRaw, type, lastModifiedAt, fields`. Constructor uses `opts.ignore ?? DEFAULT_IGNORE` (substitution, not merge). To extend without losing baseline:

1. **Pre-step (Step 1 prerequisite):** export `DEFAULT_IGNORE` from `src/subsystems/sync/runtime/deep-equal-differ.ts` (one-line change: `const DEFAULT_IGNORE` → `export const DEFAULT_IGNORE`). This is consume-only; no behavior change. Re-export from `src/subsystems/sync/index.ts`.
2. **Per-entity construction:** `new DeepEqualDiffer<CanonicalOpportunity>({ ignore: [...DEFAULT_IGNORE, 'pipelineExternalId', 'recordTypeExternalId'] })`. (For account/contact, only the three default-suspects + any entity-specific projection-only columns.)

Note: `'fields'` is in `DEFAULT_IGNORE` — that's correct. The wrapper `CrmFieldDiffer` handles `fields` separately via `eavBagEquals`. Keeping `fields` in the base differ's ignore prevents the base from flagging it via JSON-stringify equality (which would produce false positives on numeric-string drift inside the bag).

### 2. Change sources (`IChangeSource<T>`, one per provider × entity type)

For HubSpot polling: three concrete classes (one per entity type), each wrapping `HubSpotCrmAdapter.sync(creds, entityType, cursor)`. Each class:

- Has a `label` like `'hubspot-poll-opportunity'`
- Implements `listChanges(subscription)` as an async iterator that:
  - Reads `subscription.cursor` (cast to the strategy's internal cursor shape — see below)
  - Calls the adapter once (current single-page implementation), or paginates if `hasMore` (deferred unless trivial)
  - **Pre-filters by loopback fingerprint (R1 #5):** for each record, calls `loopbackFingerprintStore.check(entityType, externalId)`; if a fingerprint exists AND matches `fingerprintFields(record)`, the change source skips the record (legitimate loopback) and calls `loopbackFingerprintStore.clear(entityType, externalId)`. Both helpers (`fingerprintFields`, the store interface) already exist at `src/modules/crm/loopback/`. The orchestrator's `loopback?` input on `ExecuteSyncUseCase` remains UNSET — the subsystem's presence-only `isLoopbackEcho` is bypassed entirely.
  - Yields surviving records as one `Change<T>` per record with `source: 'poll'`, no `dedupKey`, no `providerChangedFields`
  - Each `Change.cursor` carries the watermark advancement — `ExecuteSyncUseCase` persists whatever the iterator last yielded (`execute-sync.use-case.ts:125`)

**Cursor shape per change source (R1 #10):**
```ts
type HubSpotPollCursor = { lastModifiedAt: string };  // ISO 8601, monotonic
type SalesforcePollCursor = { systemModstamp: string };  // ISO 8601, monotonic
```

The strategy types its internal cursor shape per `change-source.ts:19-26`. `subscription.cursor` is `unknown`-typed; the change source casts. The compound `CrmSyncCursor` (`{[entityType]: ISO}`) shape from `@integrations/ports/crm-types` is dropped — the new design has one subscription per entity type, scoped via `subscription.domain`. Iterator yields per-record cursor: `change.cursor = { lastModifiedAt: change.record.lastModifiedAt }`. Monotonic — last record's value wins.

For Salesforce polling: analogous three classes. The Salesforce adapter exists but is structurally similar. Adapter still consumes the existing `CrmSyncCursor` API for now (compatible — the change source unwraps `subscription.cursor` and re-wraps for the adapter). Step 10 deprecates `CrmSyncCursor` once migrations are stable.

### 3. Orchestrator (CRM-specific wrapper)

`ExecuteSyncUseCase<T>` runs ONE entity type per invocation. CRM needs to sync multiple entity types in a topo-sorted order, plus the `opportunity_contact` association post-pass, plus the typed CRM lifecycle events at the right boundaries.

Create `CrmSyncOrchestrator` (NOT a use case under `use-cases/` — it's a per-invocation composer). Responsibilities:

```ts
type CrmSyncResult = {
  counts: Record<CrmEntityType | 'opportunity_contact', { created: number; updated: number; deleted: number; noop: number }>;
  runIds: string[];          // one per entity type, returned by ExecuteSyncResult.runId
  cursors: Record<CrmEntityType, unknown>;  // post-sync cursor per domain — read from subscription.cursor after each ExecuteSyncUseCase.execute (R2 NEW-5)
  durationMs: number;
};

class CrmSyncOrchestrator {
  async execute(input: {
    integrationId: string;
    userId: string;
    provider: 'hubspot' | 'salesforce';
    rootRunId: string;
  }): Promise<CrmSyncResult> {
    // 1. Emit crm_sync_started (rootRunId on metadata for correlation drawer)
    // 2. Topo-sort CRM_ENTITY_GRAPH → ['account', 'contact', 'opportunity'] (deterministic per topo-sort.test)
    // 3. For each entity type, sequentially (NOT parallel — FK deps require account commits to flush before contacts/opportunities run):
    //    a. CrmSubscriptionSeeder.ensure(integrationId, entityType) → SyncSubscription via INSERT ... ON CONFLICT
    //    b. Build IChangeSource<T> from registry (provider × entityType) — change source owns its loopback pre-filter
    //    c. Build ISyncSink<T> for entity type
    //    d. Build CrmFieldDiffer<T> wrapping DeepEqualDiffer with the entity's ignore list
    //    e. Call ExecuteSyncUseCase<T>.execute({
    //         subscription, source, sink, differ, recorder, cursors,
    //         action: 'poll', provider, integrationId, userId,
    //         // loopback: undefined  — handled at change source per R1 #5
    //       })
    //    f. **Read back sync_run_items for this run (R1 #6):**
    //       const items = await syncRunItemRepository.findBySyncRunId(result.runId);
    //       for (const item of items.filter(i => i.operation === 'created' || i.operation === 'updated')) {
    //         emit crm_entity_persisted with { rootRunId, runId, entityType: item.entityType, externalId: item.externalId, localId: item.localId, operation: item.operation, changedFields: item.changedFields, integrationId, userId }
    //       }
    // 4. Run association post-pass (opportunity_contact) via CrmAssociationPostPass.execute() (R1 #9)
    // 5. Emit crm_sync_completed with the CrmSyncResult totals + per-entity cursors + durationMs
    // 6. On any throw, emit crm_sync_failed with partial-progress info (counts so far, last entity attempted)
  }
}
```

**Per-record cross-entity FK resolution (R1 S-3 documentation):**
- The orchestrator runs entity types sequentially in topo order (account → contact → opportunity).
- Each `OpportunitySink.upsertByExternalId` opens its OWN `db.transaction` per record. The account sync's per-record transactions commit BEFORE the opportunity sync begins.
- Therefore `AccountRepository.findByUserIdAndExternalId` from inside the opportunity sink sees committed account rows.
- Self-FK on accounts (`parentAccountExternalId` referring to another account in the same run): if the parent's per-record tx committed first (records arrive in HubSpot's lastModifiedAt order, not topo order), DB lookup resolves. If the child arrives first, parent FK is left null and reconciled on the next sync. Document as known limitation; matches today's behavior in `sync-crm-entities.use-case.ts:190-196`.

**Topo-sort determinism:** `CRM_ENTITY_GRAPH.entities = ['account', 'contact', 'opportunity']`; Kahn's algorithm in `topological-sort.ts` iterates via `Map.entries()` (insertion order) — output is deterministic. A `topological-sort.test.ts` assertion guards against silent reordering (Test plan T3).

**Event emission reconciliation:** Sinks DO NOT emit `crm_entity_persisted` (R1 #6). Step 3f above is the orchestrator's read-back-and-emit. This avoids:
- Threading `rootRunId` into `ISyncSink<T>.upsertByExternalId` (would change upstream interface — forbidden)
- The atomicity gap of "emit inside or outside the per-record tx?" (orchestrator emits AFTER `ExecuteSyncUseCase.execute` returns; the run is committed; events fire iff data persisted)

**`crm_sync_completed` payload aggregation:** the orchestrator runs three `ExecuteSyncUseCase` invocations per provider sync. Aggregate their per-result counts into the existing `crmSyncCompletedPayloadSchema` shape (`src/shared/subsystems/events/generated/schemas.ts:49`). Validate post-aggregation against the schema; mismatch is a runtime Zod failure caught in tests (Test plan T4).

### 4. Subscription seeder

`sync_subscriptions` rows are subscription-addressed: `ICursorStore` reads/writes by `subscription.id`. The orchestrator needs a row per `(integrationId, adapter='crm-sync', domain=entityType, externalRef=null)` to get a subscription id. Most syncs hit existing rows; first sync per integration creates them.

**Race-safe implementation (R1 #8):** the migration `drizzle/migrations/manual/002_sync_engine_tables.sql:51` ALREADY creates the functional unique index:
```sql
CREATE UNIQUE INDEX sync_subscriptions_scope_uq
  ON sync_subscriptions (integration_id, adapter, domain, COALESCE(external_ref, ''));
```
No new migration needed. The seeder uses `INSERT ... ON CONFLICT DO NOTHING` targeting this functional index. Drizzle's `target: [col, col, ...]` form does NOT match a functional index — must use the raw `sql` form (R2 amendment #5):

```ts
import { sql } from "drizzle-orm";
import { sync_subscriptions } from "./sync_subscription.entity";

class CrmSubscriptionSeeder {
  constructor(private readonly db: Drizzle, private readonly subscriptions: SyncSubscriptionService) {}

  async ensure(integrationId: string, entityType: CrmEntityType): Promise<SyncSubscription> {
    return await this.db.transaction(async (tx) => {
      // INSERT ... ON CONFLICT DO NOTHING — functional-index target via raw sql
      const inserted = await tx
        .insert(sync_subscriptions)
        .values({ integrationId, adapter: 'crm-sync', domain: entityType, externalRef: null, enabled: true, cursor: null })
        .onConflictDoNothing({
          target: sql`(integration_id, adapter, domain, COALESCE(external_ref, ''))`,
        })
        .returning();
      if (inserted.length > 0) return inserted[0];
      // Conflict path — read the existing row
      const existing = await this.subscriptions.findByIntegrationIdAndAdapterAndDomain(integrationId, 'crm-sync', entityType);
      if (existing.length === 0) throw new Error('seeder race anomaly — constraint mismatch?');
      if (existing.length > 1) throw new Error('seeder invariant violation: >1 row matches scope');
      return existing[0];
    });
  }
}
```

**`adapter='crm-sync'` namespacing:** the existing `sync_subscriptions` table has zombie rows from the dead `ExecuteSyncUseCase` legacy path with `adapter='hubspot-poll'` and a different cursor shape. Using `adapter='crm-sync'` for the new rows guarantees the seeder won't pick up the zombies. After cutover, the zombies can be deleted in a tidy-up pass (out of scope).

### 5. CursorStore — already exists

`PostgresCursorStore` (`src/subsystems/sync/backends/postgres-cursor.store.ts`) is the cursor backend. It implements `ICursorStore` against `SyncSubscriptionService`. Just inject it. `MemoryCursorStore` exists too if needed for tests — verify before re-creating.

### 6. Loopback — wrapped at the change-source layer (R1 #5)

The subsystem's `ExecuteSyncUseCase` accepts `loopback?: ILoopbackFingerprintStore` as an optional input — but its `isLoopbackEcho` (`execute-sync.use-case.ts:281-291`) is **presence-only-skip** with NO fingerprint match and NO clear. Legacy `isOwnEcho` (`write-crm-field.use-case.ts:115-127`) does fingerprint-match-and-clear. Adopting the subsystem's semantic regresses correctness: legitimate user edits within the 60s TTL get suppressed; stored fingerprints never clear.

**Mitigation:** the change source pre-filters by fingerprint match BEFORE yielding to `ExecuteSyncUseCase`. `loopback?` on the orchestrator's input remains unset.

```ts
// Inside HubSpotPollOpportunityChangeSource.listChanges, after adapter returns records:
for (const record of records) {
  const stored = await this.fingerprints.check('opportunity', record.externalId);
  if (stored !== null && stored.fingerprint === fingerprintFields(record)) {
    await this.fingerprints.clear('opportunity', record.externalId);
    continue;  // legitimate loopback — skip
  }
  yield {
    operation: existing(record) ? 'updated' : 'created',
    externalId: record.externalId,
    record,
    cursor: { lastModifiedAt: record.lastModifiedAt },
    source: 'poll',
  };
}
```

`fingerprintFields` and `ILoopbackFingerprintStore` already live at `src/modules/crm/loopback/`. The `StubLoopbackFingerprintStore` (or future Redis-backed) is injected into change-source factories. Subsystem extension is NOT in scope; we work around the regression locally.

---

## Migration plan

Tight sequencing — each step independently shippable, verifiable, and reversible. Echo-back gate before each step per `memory/feedback_echo_back_guard.md`.

**Step 0 — Pre-state baseline capture (R1 amendment).** Before any code changes, record:
```bash
bun x tsc --noEmit 2>&1 | tee /tmp/baseline-tsc.log              # expect: empty (clean baseline)
bun x biome check src 2>&1 | tail -3 > /tmp/baseline-biome.log    # expect: warning count
bun test src 2>&1 | tail -5 > /tmp/baseline-test.log              # expect: backend pass count + frontend-leak baseline
```
Pin the numbers in the PR description. AC#6 ("no new biome warnings") is unfalsifiable without this baseline.

**Step 0a — Suppress audit-table lifecycle emission (R1 #2).** Hand-extend the three audit-table services with a `HAND-EXTENDED GENERATED FILE` banner at the top of each:
```ts
// src/modules/sync_runs/sync_run.service.ts (and sync_run_item.service.ts, sync_subscription.service.ts)
// HAND-EXTENDED GENERATED FILE — preserved on regen.
// Reason: audit-table CRUD has no semantic consumer; suppress lifecycle events to avoid
// flooding domain_events with sync_run.created/updated, sync_run_item.created, sync_subscription.updated.
@Injectable()
export class SyncRunService extends BaseService<SyncRunRepository, SyncRun> {
  protected emitLifecycleEvents = false;
  protected entityName = 'sync_run';
  // ... rest preserved
}
```
Add entries to `docs/hand-extended-generated-files.md`.

**Suppression test pattern (R2 NEW-3 / amendment #4):** since `emitLifecycleEvents` is `protected`, the unit test cannot read it directly. Test via observable behavior — spy on the event bus and assert no lifecycle event after `service.update()`:

```ts
// src/modules/sync_runs/sync_run.service.test.ts
import { vi } from "vitest";
import { TypedEventBus } from "@subsystems/events";

it("does not emit lifecycle events", async () => {
  const eventBus = new TypedEventBus(/* test backend */);
  const publishSpy = vi.spyOn(eventBus, "publish");
  const service = new SyncRunService(repo, eventBus);  // injection wiring
  const created = await service.create({ /* required fields */ });
  await service.update(created.id, { status: "success" });
  // Assert: zero publishes for sync_run.* event types
  const lifecycleCalls = publishSpy.mock.calls.filter(([evt]) =>
    evt.type === "sync_run.created" || evt.type === "sync_run.updated" || evt.type === "sync_run.field_changed",
  );
  expect(lifecycleCalls).toHaveLength(0);
});
```
Mirror for `sync_run_item.service.test.ts` and `sync_subscription.service.test.ts`.

**Step 0b — Move `SyncRunRecorderService` to subsystem (R1 #7).** Impact radius is small (R2 NEW-4): only 2 import sites today.
```bash
git mv src/modules/crm/sync/orchestration/sync-run-recorder.service.ts src/subsystems/sync/runtime/sync-run-recorder.service.ts
```
Update:
- `src/subsystems/sync/runtime/index.ts` — add `export * from "./sync-run-recorder.service"`
- `src/subsystems/sync/runtime/execute-sync.use-case.ts:4` — change `from "../../../modules/crm/sync/orchestration/sync-run-recorder.service"` to `from "./sync-run-recorder.service"` (resolves the layering bug)
- `src/modules/crm/sync/crm-sync.module.ts:14` — change `from "./orchestration/sync-run-recorder.service"` to `from "@subsystems/sync"`

Run `tsc --noEmit`; should be clean.

**Step 0c — Verify subscription unique constraint applied.** Already exists at `drizzle/migrations/manual/002_sync_engine_tables.sql:51` as a functional index `sync_subscriptions_scope_uq` (R2 NEW-1 was incorrect — confirmed present). Verify via:
```bash
psql "$DATABASE_URL" -c "
  SELECT indexname FROM pg_indexes
   WHERE schemaname = 'public' AND tablename = 'sync_subscriptions' AND indexname = 'sync_subscriptions_scope_uq';
"  # should return one row
```
If empty, the migration didn't run — investigate the `drizzle-kit migrate` history before proceeding.

**Step 1 — Sinks first (no behavior change yet).** Implement `OpportunitySink`, `AccountSink`, `ContactSink` as `ISyncSink<TCanonical>`. Each `findByExternalId` populates `fields` via `FieldValueService.findMergedByEntity` (R1 #4). Sinks do NOT receive `TypedEventBus` (R1 #6). Add unit tests with mocked services. Don't wire them in yet. ✅ green tests.

**Step 2 — `CrmFieldDiffer` + `eav-equals` lift.** Implement `CrmFieldDiffer<T>` per §Design §1 with `eavBagEquals` lifted from `entity-sync-ports.ts`. Wire ignore lists per entity (`pipelineExternalId`, `recordTypeExternalId`, `providerMetadata`). Unit test against canonical fixtures with column-only, EAV-only, both, neither. ✅ green tests.

**Step 3 — Change sources with loopback pre-filter (R1 #5).** Implement HubSpot poll change sources for opportunity, account, contact. Each constructor takes `ILoopbackFingerprintStore`; `listChanges` pre-filters by fingerprint match-and-clear. Cursor shape per R1 #10. Salesforce can come second (user is on HubSpot today). Unit test the loopback skip path with a stored fingerprint. ✅ green tests.

**Step 4 — `CrmSubscriptionSeeder`.** Race-safe via `INSERT ... ON CONFLICT DO NOTHING RETURNING` (R1 #8). Unit test the conflict path (insert two same-scope rows from different transactions, expect one row + the existing row returned). ✅ green tests.

**Step 4a — `CrmAssociationPostPass` extraction (R1 #9).** Extract `syncOpportunityContacts` (`sync-crm-entities.use-case.ts:429-457`) and `OpportunityContactAssociationSyncPort` into a standalone injectable `CrmAssociationPostPass`. Method signature: `execute(input: { provider, integrationId, userId, accountIdMap, contactIdMap }): Promise<{ created: number; deleted: number }>`. Don't delete the use case yet — leave the method in place too until step 9. ✅ green tests.

**Step 5 — `CrmSyncOrchestrator`.** Composes change source + sink + differ + ExecuteSyncUseCase per entity, then `CrmAssociationPostPass`. Reads back `sync_run_items` per run and emits `crm_entity_persisted` per non-noop (R1 #6). `crm_sync_completed` payload per `crmSyncCompletedPayloadSchema`. Unit test with mocked `ExecuteSyncUseCase`, asserting:
- Topo-sort order ['account', 'contact', 'opportunity'] (T3)
- Call sequence per entity: seeder.ensure → source — sink — differ resolved → ExecuteSyncUseCase.execute → read-back → emit (T4)
- Error path emits `crm_sync_failed` with partial counts
- Aggregated payload validates against `crmSyncCompletedPayloadSchema`
✅ green tests.

**Step 6 — Wire it.** Update `crm-sync.factory.ts`: instead of building `SyncCrmEntitiesUseCase`, build `CrmSyncOrchestrator`. Register the new providers in `crm.module.ts` (sinks, change sources, seeder, orchestrator, differ factory). Update `crm-sync.job.ts` if its return type narrows. Run `tsc --noEmit`. ✅ green build.

**Step 7 — Live validation (poll-until-completed, R1 amendment for E1).** Backend on `:9100`, integration `76968350-56a8-4d61-9579-80e712031cb0` connected, `pts dev` up.

```bash
T0=$(date -u +%Y-%m-%dT%H:%M:%SZ)

# Helper — poll for completion event
wait_for_sync() {
  local since=$1
  for i in {1..30}; do
    local count=$(curl -s "http://localhost:9100/api/observability/events?since=$since&limit=500" \
      | jq '[.items[] | select(.type == "crm_sync_completed" or .type == "crm_sync_failed")] | length')
    [ "$count" -gt 0 ] && return 0
    sleep 1
  done
  echo "FAIL: sync did not complete within 30s" && return 1
}

# First sync (with the integration's existing 2026-04-21 cursor, this is effectively a no-op too —
# fresh integrations would emit crm_entity_persisted at this point, but this integration is already populated)
curl -fsS -X POST http://localhost:9100/crm/integrations/76968350-56a8-4d61-9579-80e712031cb0/sync
wait_for_sync $T0

# Second sync (no-op proof — should be identical to first if no real changes)
T1=$(date -u +%Y-%m-%dT%H:%M:%SZ)
curl -fsS -X POST http://localhost:9100/crm/integrations/76968350-56a8-4d61-9579-80e712031cb0/sync
wait_for_sync $T1

# AC#1 predicate — fails loudly (R1 amendment for E2; R2 amendment #1 adds completeness check)
EVENTS_JSON=$(curl -s "http://localhost:9100/api/observability/events?since=$T1&limit=500")
echo "$EVENTS_JSON" | jq -e '.items | map(.type) | unique | map(select(. != "crm_sync_started" and . != "crm_sync_completed")) | . == []' \
  || (echo "FAIL: unexpected event types in no-op sync"; echo "$EVENTS_JSON" | jq '.items | group_by(.type) | map({type:.[0].type, count:length}) | sort_by(-.count)'; exit 1)
# Completeness — sync actually ran (R2 N-1 mitigation):
echo "$EVENTS_JSON" | jq -e '[.items[] | select(.type == "crm_sync_started")] | length >= 1' \
  || (echo "FAIL: no crm_sync_started in T1 window — sync didn't actually run"; exit 1)
```

Capture the cumulative event-by-type breakdown for both syncs and pin to PR description.

**Note on cold-vs-warm "first sync" (R2 N-2):** for the pinned integration `76968350-…`, cursors already exist from 2026-04-21. The first sync after Step 0 is effectively also a no-op (worker re-fetches with the existing cursor; HubSpot returns 0 records modified since). The integration test (T1 scenario 1) covers true cold-sync with `crm_entity_persisted` cascade against a freshly-seeded integration. Live AC#1 is about the no-op floor; both syncs should look the same.

**Step 8 — Cursor persistence + restart-survival proof (R1 #11).**

Pre-restart cursor capture (R2 amendment #3 — `$DATABASE_URL` is the canonical env var; `CRM_DEV_DATABASE_URL` was a typo):
```bash
psql "$DATABASE_URL" -c "
  SELECT id, domain, cursor, last_sync_at
    FROM sync_subscriptions
    WHERE adapter = 'crm-sync' AND integration_id = '76968350-56a8-4d61-9579-80e712031cb0'
    ORDER BY domain;
" | tee /tmp/cursors-pre-restart.log
```
Should show 3 rows with non-null `cursor`, `last_sync_at` recently updated.

Restart workers ONLY (NOT postgres/backend) — R2 amendment #2: `pts services` manages Docker only; worker processes (`bun worker.ts`) need a direct kill.
```bash
# Kill worker processes; pts dev / overmind respawns
pkill -f 'bun worker.ts'
sleep 3
# Verify both workers are back up
ps -ef | grep -E '[b]un worker.ts' | wc -l    # should print 2 (worker-events + worker-user)
```

Post-restart cursor capture + diff with marker (R2 amendment #8):
```bash
psql "$DATABASE_URL" -c "..." | tee /tmp/cursors-post-restart.log
if diff -q /tmp/cursors-pre-restart.log /tmp/cursors-post-restart.log >/dev/null; then
  echo CURSORS_IDENTICAL
else
  echo CURSORS_DIVERGED && diff /tmp/cursors-pre-restart.log /tmp/cursors-post-restart.log && exit 1
fi
```

Restart-survival sync:
```bash
T2=$(date -u +%Y-%m-%dT%H:%M:%SZ)
curl -fsS -X POST http://localhost:9100/crm/integrations/76968350-56a8-4d61-9579-80e712031cb0/sync
wait_for_sync $T2
# AC#2 predicate — same as AC#1 jq, but on T2 window. Plus completeness check.
EVENTS=$(curl -s "http://localhost:9100/api/observability/events?since=$T2&limit=500")
echo "$EVENTS" | jq -e '.items | map(.type) | unique | map(select(. != "crm_sync_started" and . != "crm_sync_completed")) | . == []' \
  || (echo "FAIL: post-restart sync emitted unexpected types"; echo "$EVENTS" | jq '.items | group_by(.type) | map({type:.[0].type,count:length})'; exit 1)
echo "$EVENTS" | jq -e '[.items[] | select(.type == "crm_sync_started")] | length >= 1' \
  || (echo "FAIL: post-restart sync didn't run"; exit 1)
```

**Step 9 — `sync_runs` audit verification.** After Step 7:
```bash
psql "$DATABASE_URL" -c "
  SELECT id, entity_type, status, records_found, records_processed, started_at
    FROM sync_runs
    WHERE started_at >= '$T0'
    ORDER BY started_at, entity_type;
"
psql "$DATABASE_URL" -c "
  SELECT sync_run_id, entity_type, operation, COUNT(*)
    FROM sync_run_items
    WHERE created_at >= '$T0'
    GROUP BY 1,2,3
    ORDER BY 1,2,3;
"
```
For the two no-op syncs, expect 6 `sync_runs` rows total (3 entity types × 2 syncs); all have `status='success'` or `status='no_changes'`. All `sync_run_items` rows from these syncs should have `operation='noop'` (or `'noop_loopback'` if any survive the change source's loopback pre-filter). For the real-change sync (Step 10), one additional row with `operation='updated'` and `changed_fields` containing the touched column.

**Note:** `SyncRunRecorderService.startRun` runs unconditionally (before the differ); even noop runs produce a `sync_runs` row. If you see < 6 rows, the recorder is being skipped on some path — investigate before continuing.

**Step 10 — Real-change cascade verification (R1 amendment for E3).** Touch one HubSpot deal name via the HubSpot UI or API. Then:
```bash
T3=$(date -u +%Y-%m-%dT%H:%M:%SZ)
curl -fsS -X POST http://localhost:9100/crm/integrations/76968350-56a8-4d61-9579-80e712031cb0/sync
wait_for_sync $T3
ROOT_RUN_ID=$(curl -s "http://localhost:9100/api/observability/events?since=$T3&limit=10" \
  | jq -r '.items[] | select(.type == "crm_sync_started") | .metadata.rootRunId')

curl -s "http://localhost:9100/api/observability/events?since=$T3&limit=500" \
  | jq --arg rrid "$ROOT_RUN_ID" '.items
      | map(select(.metadata.rootRunId == $rrid))
      | group_by(.type) | map({type:.[0].type, count:length})'
# Expected:
# [{"type":"crm_entity_persisted","count":1},
#  {"type":"crm_sync_completed","count":1},
#  {"type":"crm_sync_started","count":1},
#  {"type":"opportunity.field_changed","count":N},
#  {"type":"opportunity.updated","count":1}]

psql "$DATABASE_URL" -c "
  SELECT operation, changed_fields
    FROM sync_run_items
    WHERE created_at >= '$T3' AND operation = 'updated'
    ORDER BY created_at DESC LIMIT 1;
"
# Expected: changed_fields = '{"name": {"from": "...", "to": "..."}}'
```

**Step 11 — Delete the dead code** listed in "Goal state → What gets deleted" above. Includes the e2e test rewrite (T1). Re-run `bun test` + `tsc --noEmit`. ✅ green.

**Step 12 — Update CLAUDE.md.** Remove the `StubSyncSubscriptionStore` line from the "What's Stubbed" table. Note `sync_runs` is now wired into the production path. Update any reference to old `SyncCrmEntitiesUseCase` paths. Drop the `CrmSyncCursor` compound shape from `@integrations/ports/crm-types`.

**Cutover risk:** there's no flag — flip is atomic. Mitigation is the live validation in Steps 7/8/9/10 before deleting old code in Step 11. If anything regresses, the old code is still in git history and the change is one revert.

---

## Test plan

### Unit tests

- `OpportunitySink.test.ts` / `AccountSink.test.ts` / `ContactSink.test.ts` — for each: noop case, create case, update case, delete case, EAV-only-change case, FK-resolution case (parent account in same run committed before child), FK-not-found case (throws `FkResolutionError`), tx-rollback-on-failure case. **Verify `findByExternalId` populates `fields` via `FieldValueService.findMergedByEntity`.**
- `CrmFieldDiffer.test.ts` — column-only change → `updated` with column diff; EAV-only change → `updated` with `fields` diff; both → `updated` with merged diff; neither → `noop`; `null` existing → `created`; numeric-string-tolerant comparator behaves as `'42' === 42`.
- `HubSpotPollOpportunityChangeSource.test.ts` (and account/contact analogues) — mock the adapter, verify (i) the iterator advances cursor correctly per record (`change.cursor.lastModifiedAt === record.lastModifiedAt`); (ii) `source: 'poll'` set, `dedupKey`/`providerChangedFields` undefined; (iii) **loopback skip path: stored fingerprint matching the incoming record causes the record to be filtered out AND `clear()` to be called**; (iv) stored-but-non-matching fingerprint does NOT skip.
- `CrmSubscriptionSeeder.test.ts` — first call creates row; second returns existing; **concurrent first-call simulation** (two transactions try to insert simultaneously) — exactly one row exists, both return it (T8 race-safety).
- `CrmAssociationPostPass.test.ts` — extracted post-pass behavior preserved (mirror of today's `syncOpportunityContacts` tests).
- `CrmSyncOrchestrator.test.ts` (T2/T4) — mock `ExecuteSyncUseCase`. Assert:
  - **Topo-sort order is `['account', 'contact', 'opportunity']`** (T3) — explicit assertion against `topologicalSort(CRM_ENTITY_GRAPH).map(n => n)`.
  - **Call sequence per entity** (T4): `seeder.ensure → IChangeSource constructed → ISyncSink constructed → CrmFieldDiffer constructed → ExecuteSyncUseCase.execute called with the correct injection bag → syncRunItemRepository.findBySyncRunId called with returned runId → crm_entity_persisted emitted per non-noop item`.
  - First-sync (cold): emits `crm_sync_started` + 3× `ExecuteSyncUseCase.execute` + post-pass + `crm_sync_completed`.
  - Second-sync (no-op): same call shape but ALL `sync_run_items` are `noop` → ZERO `crm_entity_persisted` emitted.
  - Real-change: ONE `sync_run_items` row with `operation='updated'` → exactly ONE `crm_entity_persisted` emitted, with the right `changed_fields`.
  - Error path: throw inside one of the per-entity `execute` calls → `crm_sync_failed` emitted with partial `counts`, `runIds` capturing successful runs only.
  - Aggregated payload matches `crmSyncCompletedPayloadSchema` (Zod parse succeeds).
- `sync_run.service.test.ts` / `sync_run_item.service.test.ts` / `sync_subscription.service.test.ts` — assert `service.emitLifecycleEvents === false` (codifies Step 0a carve-out).

### Integration test (T1, R1 amendment) — `crm-sync.orchestrator.e2e.test.ts`

Env-gated by `CRM_E2E_DATABASE_URL`. TestContainers Postgres or local-DB-with-cleanup. Replace `sync-crm-entities.e2e.test.ts` deletion with this. Coverage:

1. **Cold sync** seeds three `sync_subscriptions` rows (account/contact/opportunity), `cursor` populated post-run, `last_sync_at` recently set; `sync_runs` has 3 new rows; `sync_run_items` has rows for fetched records.
2. **Re-instantiate services** (simulates worker restart — destroy + recreate the NestJS test module). Run sync again. Assert: cursors are READ correctly post-recreation; second sync's `sync_run_items` are all `operation='noop'`.
3. **Mocked HubSpot adapter** returning identical records → no `crm_entity_persisted` emitted (verify via test event-bus subscriber).
4. **Mocked HubSpot adapter** returning one record with a changed name → exactly one `crm_entity_persisted` for that record + `opportunity.updated` + `opportunity.field_changed` (via test bus).
5. **Concurrent seeder calls** (race test). Setup: `beforeEach` creates two `integrations` rows via `IntegrationService.create` (different `userId` values). Test body: `await Promise.all([orchestrator.execute(intA), orchestrator.execute(intB)])`. Assert: each integration ends with EXACTLY 3 `sync_subscriptions` rows in its scope (no cross-contamination, no duplicate-row failures, no `INSERT ... ON CONFLICT` errors propagating). Also test concurrent calls for the SAME integration: two parallel `orchestrator.execute(integrationA)` start when `sync_subscriptions` is empty; assert exactly 3 rows post-test (the seeder's INSERT ... ON CONFLICT serializes correctly).

This replaces fragility around the live-validation Step 8 restart proof — CI provides automated validation; live is the human smoke-test.

### Live validation (mandatory before merge)

The exact procedure from Steps 7/8/9/10 above. Capture all the artifacts listed in Acceptance Criteria evidence checklist and pin to PR description.

### Regression coverage

`src/modules/crm/use-cases/__tests__/sync-crm-entities.e2e.test.ts` is REPLACED by `crm-sync.orchestrator.e2e.test.ts` above (R6 — listed in "What gets deleted"). Existing assertions about idempotency + `sync_runs` audit population port forward; assertions about the legacy `SyncCrmEntitiesUseCase` API are dropped.

---

## Acceptance criteria

The spec is done when all of these hold. Each criterion has an **evidence procedure** the validator will execute post-build; PR description carries the captured artifacts (R1 #12).

### AC#1 — No-op sync emits ONLY `crm_sync_started` + `crm_sync_completed`

`pts dev` running, two consecutive syncs against the seed HubSpot portal. Procedure: Step 7 above. **Falsification:** the jq predicate at the end of Step 7 exits non-zero. **Permitted event types:** `crm_sync_started`, `crm_sync_completed`. **Forbidden in no-op windows:** `crm_entity_persisted`, `crm_sync_failed`, `<entity>.updated`, `<entity>.field_changed`, `<entity>.created`, `<entity>.deleted`, `field_value.*`, `sync_run.*`, `sync_run_item.*`, `sync_subscription.*` (R1 #2 — these last three are why audit-table emission is suppressed).

**Evidence:** jq output for both sync windows; assertion command exit code 0.

### AC#2 — Restart-survival proof (cardinal stub-elimination)

Procedure: Step 8 above. **Falsification:** post-restart cursor diff is non-empty, OR post-restart sync exits the AC#1 predicate non-zero.

**Evidence:** `/tmp/cursors-pre-restart.log` and `/tmp/cursors-post-restart.log` (+ `diff` showing identical), AC#1 predicate exit code 0 for the restart sync.

### AC#3 — `sync_runs` audit rows present

Procedure: Step 9 above. Each sync produces 3 `sync_runs` rows with `status='success'` or `status='no_changes'` and matching `started_at >= T0`.

**Evidence:** SQL output of `SELECT id, entity_type, status, records_found, records_processed FROM sync_runs WHERE started_at >= '$T0'`.

### AC#4 — `sync_run_items` records the diff

For no-op syncs: all rows have `operation='noop'` (or `noop_loopback`); `changed_fields = '{}'`. For real-change syncs: a row with `operation='updated'` and `changed_fields` parses against the `FieldDiffSchema` (`{ [field]: { from, to } }` per ADR-0003).

**Procedure:** Step 9 above for no-op rows; Step 10 above for the updated row.

**Evidence:** SQL output of `SELECT operation, changed_fields FROM sync_run_items` filtered to the test windows; jq schema-parse against `FieldDiffSchema`.

### AC#5 — Real-change cascade

Procedure: Step 10 above. Touching one HubSpot deal name → exactly: 1× `crm_sync_started`, 1× `crm_entity_persisted` (correlated by `metadata.rootRunId`), 1× `opportunity.updated`, ≥1× `opportunity.field_changed`, 1× `crm_sync_completed` for the touched record's run window. PLUS one new `sync_run_items` row with `operation='updated'` and `changed_fields = {"name": {"from": "...", "to": "..."}}`.

**Evidence:** jq grouped output keyed by `metadata.rootRunId`, SQL output of `sync_run_items.changed_fields`.

### AC#6 — `bun test` green; `tsc --noEmit` clean; no NEW biome warnings vs Step 0 baseline

**Falsification:** any backend test that was passing pre-merge fails post-merge; `tsc --noEmit` errors; biome warning count exceeds the Step 0 baseline.

**Evidence:** `bun test src` output (passes match Step 0 baseline ± expected diff for new tests added); `bun x tsc --noEmit` output (empty); `bun x biome check src` output (warning count ≤ baseline).

### AC#7 — Dead code deleted

Files listed in "Goal state → What gets deleted" no longer exist. Verified via `for f in <list>; do test ! -e "$f" || echo MISSED "$f"; done` (no `MISSED` lines).

### AC#8 — CLAUDE.md updated

`StubSyncSubscriptionStore` row removed from "What's Stubbed" table. Reference to `SyncCrmEntitiesUseCase` purged. `CrmSyncCursor` no longer named in active text.

### Required PR-description evidence checklist (R1 #12)

The builder MUST paste these into the PR description before requesting review:

- [ ] Step 0 baseline numbers (tsc errors, biome warnings, bun test pass count)
- [ ] First-sync jq output (against the pinned integration with existing 2026-04-21 cursor — expected to look identical to the second sync; both should be no-op with only `crm_sync_started` + `crm_sync_completed`. True cold-sync coverage lives in T1 integration test, not live validation.)
- [ ] Second-sync (no-op) jq output (AC#1 predicate exit code 0; completeness predicate exit code 0)
- [ ] `sync_subscriptions` SELECT showing 3 `crm-sync` rows with non-null cursor
- [ ] `sync_runs` SELECT showing 6 new rows (3 entity types × 2 syncs) in `success`/`no_changes` status. Verify `SyncRunRecorderService.startRun` is invoked even on noop runs; otherwise the count is < 6.
- [ ] `sync_run_items` SELECT (no-op rows have `operation='noop'`)
- [ ] Pre-restart cursor capture
- [ ] Post-restart cursor capture + diff exit code 0 with marker `CURSORS_IDENTICAL`
- [ ] Post-restart sync jq output (AC#1 + completeness predicate exit codes 0)
- [ ] Real-change sync jq output grouped by `metadata.rootRunId` (5-event cascade)
- [ ] Real-change `sync_run_items` row (`operation='updated'`, `changed_fields={name: ...}`)
- [ ] Final `bun x tsc --noEmit`, `bun test src`, `bun x biome check src` outputs (delta vs Step 0 baseline)

---

## Out of scope (separate specs / followups)

- **Replace `StubLoopbackFingerprintStore` with a Redis backend.** Single-process worker topology means the stub works in current dev — it's a multi-process correctness gap, not a today problem. Spec separately. ioredis is already in `package.json`.
- **Replace `InMemoryOAuthStateStore` with a Redis backend.** Same reasoning — single backend instance in current topology. Spec separately.
- **Tidy zombie rows** from the legacy `ExecuteSyncUseCase` path (`adapter='hubspot-poll'` rows in `sync_subscriptions`, plus the legacy `sync_runs`/`sync_run_items` rows from before this convergence). Harmless, can be deleted in a tidy-up PR.
- **Migrate the `opportunity_contact` association sync** to a sink-shaped abstraction. Currently lives as a separate post-pass. Defer — associations cross two entities and don't fit `ISyncSink<T>` cleanly without subsystem extension.
- **CDC + webhook change sources** for HubSpot/Salesforce. Not blocking; the convergence in this spec is what unblocks them later.
- **Upstream codegen-patterns#219 `tier: audit`** for `crm_sync_started/completed`. When merged, the no-op floor drops from 2 → 0 (events become bridge-inert). This spec doesn't depend on it.
- **EAV diff comparator upstream extraction.** R1 locked in option A — `CrmFieldDiffer<T>` lifts `eavBagEquals` to a CRM-shared module. NOT extracted to the upstream `IFieldDiffer<T>` subsystem in this spec; if HubSpot CDC or Salesforce CDC wants the same idempotency, they reuse `CrmFieldDiffer`. Upstream extraction (a generic EAV-aware differ) waits for a third consumer outside the CRM domain.
- **`SyncCrmEntitiesUseCase`-style bespoke orchestrator pattern as upstream extension point.** If after this spec we hit a third consumer that needs the same wrapping shape, propose it then per ADR-14 / build-first-extract-later. Don't pre-design.
- **Loopback subsystem semantic fix.** The subsystem's `isLoopbackEcho` is presence-only (`execute-sync.use-case.ts:281-291`). R1 #5 wraps locally; doesn't push fingerprint-match-and-clear up. Upstream proposal lives in a follow-up spec when a second consumer needs it.
- **Audit-table emission upstream primitive.** R1 #2 hand-extends three local services. The cleaner upstream answer is a YAML-level `emit_lifecycle_events: false` flag on the entity definition (regenerated services). Defer — propose to upstream after this spec lands.
- **`pts services restart worker-user`** if it doesn't exist as a CLI verb today, the implementer documents the exact PID-kill incantation. CLI extension is out of scope.
- **Tidy zombie sync subscriptions (`adapter='hubspot-poll'`)** — separate cleanup PR after convergence is stable.

---

## Notes for the implementing agent

- **You have been delegated this spec.** A previous session (2026-04-25 morning) completed the user-facing event-volume fix locally and committed it (`b660e13 fix(crm): numeric-string-tolerant EAV diff + final cleanup`); that fix is now on `main`. This convergence is the structural follow-up. R1 amendments above are LOCKED IN — they aren't suggestions.
- **Branch:** `feat/crm-sync-converge-on-subsystem` (already cut from main during orchestration). Keep all work on this branch; precursor PRs not necessary.
- **Runtime is delegated to a `dev-runner` orchestration sub-agent.** That agent owns `pts dev` and the worker processes — backend on `:9100`, frontend on `:4001` (port-shifted; was 4000), postgres on `:6432`, HubSpot integration `76968350-56a8-4d61-9579-80e712031cb0` connected (token auto-refreshes via `OAuth2RefreshStrategy`). Communicate via the orchestrator (parent agent) with operations like "trigger-sync", "restart-workers", "tail-events <since-iso>". Don't run `pts dev` yourself — you'll fight the existing instance.
- **HubSpot integration id pinned for the seed portal:** `76968350-56a8-4d61-9579-80e712031cb0`. If absent, run `bun scripts/hubspot-seed.ts` per `.claude/skills/hubspot/SKILL.md`.
- **Diagnostic logging:** worker stdout is piped (not a file). For dev-time debugging, write to `/tmp/sales-patterns-{whatever}.log` from the code via `Bun.write`. Strip the diagnostics before committing each step.
- **Echo-back guard** (`memory/feedback_echo_back_guard.md`) — MANDATORY: before your first file write per migration step, restate (a) branch name (`feat/crm-sync-converge-on-subsystem`), (b) the commit message you'll use, (c) which step number you're on, and (d) which files you intend to create/edit. Wait for the orchestrator to confirm.
- **Design-loop disposition:** R1 found 12 amendments — they're already inlined above. Builder doesn't re-litigate locked decisions. If you discover a NEW structural gap during build, surface it to the orchestrator before papering over.
- **Don't touch upstream codegen-patterns** — R1 #2's local hand-extension and R1 #5's local loopback wrapper are explicitly chosen over upstream changes.
- **Per-step commit cadence:** one commit per migration step (Step 0a, 0b, 0c, 1, 2, 3, 4, 4a, 5, 6, 7-pre-validation, then validation captures get committed as docs in the PR). Conventional-commit format. Each step independently revertable.
