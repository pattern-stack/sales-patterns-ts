# Converge CRM sync onto the upstream sync subsystem

**Date:** 2026-04-25
**Status:** Draft — ready for specifier+validator review per the design-loop pattern (see `memory/feedback_design_loop_pattern.md`)
**Author:** Claude (after live diagnosis session 2026-04-24)
**Builds on:** `specs/2026-04-16-crm-sync-engine-overhaul.md` (the original CRM Sync Engine Overhaul)
**Related upstream:** `pattern-stack/codegen-patterns` epic #60 (sync subsystem Phase 1) — already extracted into `src/subsystems/sync/`

---

## TL;DR

`SyncCrmEntitiesUseCase` was hand-rolled as a CRM-specific orchestrator with bespoke ports. Codegen-patterns ships a generic sync subsystem (`ExecuteSyncUseCase<T>`, `IChangeSource<T>`, `ISyncSink<T>`, `ICursorStore`, `SyncRunRecorderService`) that already lives at `src/subsystems/sync/`. This spec converges the CRM module onto it.

The convergence eliminates **three concrete defects in one pass**:
1. **Cursors don't survive worker restarts** — bespoke `StubSyncSubscriptionStore` (in-memory `Map`) is wired instead of the shipped `PostgresCursorStore`.
2. **`sync_runs`/`sync_run_items` are zombie tables** — the production path doesn't write them; only the dead `ExecuteSyncUseCase` (legacy) does.
3. **Bespoke local diff helpers** in `src/modules/crm/use-cases/persistence-diff.ts` (shipped 2026-04-25 morning) duplicate the subsystem's `DeepEqualDiffer`.

It also stops the divergence from compounding: any future provider adapter (next: HubSpot CDC, Salesforce CDC, webhook receivers) can compose `ExecuteSyncUseCase<T>` instead of re-deriving an orchestrator.

The user-facing symptom that triggered this work — *"no-op sync emits ~80 events"* — was already fixed earlier on 2026-04-25 by the local persistence-diff change. This spec is the structural follow-up: same correctness, smaller surface area, no divergent ports.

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
5. **Codegen-generated services unmodified** unless explicitly hand-extended and tracked in `docs/hand-extended-generated-files.md`.
6. **Don't trade correctness for cleanliness**: HubSpot's `GTE` since-cursor is at-least-once by design. Preserve it. Idempotency lives at the write layer, not by switching to `GT`.
7. **Events are the domain interface, not implementation detail**: the five typed CRM events (`crm_sync_started`, `crm_sync_completed`, `crm_sync_failed`, `crm_entity_persisted`, plus the BaseService lifecycle events `<entity>.updated`/`<entity>.field_changed`) have downstream consumers. They must continue to fire iff a real change happened. Do not suppress legitimate emissions.

---

## Goal state

After this spec is implemented:

```
src/modules/crm/sync/
  change-sources/
    hubspot-poll-account.change-source.ts         IChangeSource<CanonicalAccount>
    hubspot-poll-contact.change-source.ts         IChangeSource<CanonicalContact>
    hubspot-poll-opportunity.change-source.ts     IChangeSource<CanonicalOpportunity>
    salesforce-poll-account.change-source.ts      IChangeSource<CanonicalAccount>     (analogous)
    salesforce-poll-contact.change-source.ts      IChangeSource<CanonicalContact>
    salesforce-poll-opportunity.change-source.ts  IChangeSource<CanonicalOpportunity>
  sinks/
    account.sink.ts                                ISyncSink<CanonicalAccount>
    contact.sink.ts                                ISyncSink<CanonicalContact>
    opportunity.sink.ts                            ISyncSink<CanonicalOpportunity>
  orchestration/
    crm-sync.orchestrator.ts                       composes ExecuteSyncUseCase<T> per entity type, emits CRM lifecycle events around the run
    crm-subscription-seeder.ts                     ensures sync_subscriptions row exists per (integration, entityType)
```

What gets **deleted**:

- `src/modules/crm/use-cases/sync-crm-entities.use-case.ts` (hand-rolled orchestrator)
- `src/modules/crm/use-cases/sync-crm-entities.contracts.ts` (bespoke ports — `OpportunitySyncPort`, `AccountSyncPort`, `ContactSyncPort`, `FieldValueSyncPort`, `OpportunityExistingRow` etc.)
- `src/modules/crm/use-cases/persistence-diff.ts` (replaced by subsystem `DeepEqualDiffer`)
- `src/modules/crm/wiring/entity-sync-ports.ts` (the `createOpportunitySyncPort`/`createAccountSyncPort`/`createContactSyncPort`/`createFieldValueSyncPort`/`createTransactionRunner` factories — sinks now own the composition directly)
- `src/modules/crm/subscriptions/sync-subscription.store.ts` (the `ISyncSubscriptionStore` + `StubSyncSubscriptionStore` interface and impl). The CLAUDE.md "What's Stubbed" entry for `StubSyncSubscriptionStore` becomes resolved.
- `src/modules/crm/use-cases/__tests__/sync-crm-entities.use-case.test.ts` (replaced by tests against the new orchestrator)
- `src/modules/crm/use-cases/__tests__/loopback-integration.test.ts` (replaced — loopback now wired into `ExecuteSyncUseCase` directly)
- `src/modules/crm/sync/orchestration/sync-run-recorder.service.ts` is **moved** to `src/subsystems/sync/runtime/` if not already there, OR kept where it is and just consumed (it's already injectable). Verify before moving.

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

- Speaks the canonical T externally — `findByExternalId` returns the canonical projection of the local row (so the subsystem's `DeepEqualDiffer` compares like-for-like against `change.record` from the adapter)
- Composes the entity service + `FieldValueService` inside `db.transaction` (per ADR-13 revised)
- Resolves cross-entity FKs via repository lookups (e.g. `accountId` from `accountExternalId` via `AccountRepository.findByUserIdAndExternalId`)
- Stamps `userId` and `provider` from the inputs `ExecuteSyncUseCase` already passes through
- Returns `{ id, saved: TCanonical }`

**The key behavioral requirement:** when the subsystem's differ returns `'noop'` (which it will when the canonical projection of local equals incoming), `ExecuteSyncUseCase` skips `upsertByExternalId` entirely. Lifecycle events from `BaseService.update` therefore don't fire. This replaces the manual `classifyOperation` + `crm_entity_persisted` gating in today's `SyncCrmEntitiesUseCase`.

**Critical: the canonical projection must be lossless for the columns that round-trip.** The current `OpportunitySyncSink.localToCanonical` (now-dead code in `src/modules/crm/sync/sinks/opportunity-sync.sink.ts`) hardcodes `pipelineExternalId: null` because the column doesn't exist on the local row. Today's `persistence-diff.ts` works around this by simply not diffing `pipelineExternalId`. Mirror that: the canonical projection should match what the differ will see — for fields that aren't stored, the projection returns whatever the adapter would produce when re-fetching the same record (or omits them, since `DeepEqualDiffer` ignores keys absent on both sides per its `keysToCompare` logic). Write a comment explaining this in each sink.

**EAV diffing requirement:** the differ doesn't know about EAV. Today's `eavBagEquals` (with numeric-string tolerance) lives in `entity-sync-ports.ts`. In the new shape, the sink's `findByExternalId` returns a canonical T that has the merged `fields: Record<string, unknown>` bag populated from `FieldValueService.findMergedByEntity`. The differ's `DEFAULT_IGNORE` already includes `'fields'`, so the bag is NOT compared — which **breaks idempotency for EAV-only changes.**

Two options for EAV diff handling — pick one in implementation, document the choice:

- **A) Override `DeepEqualDiffer` for CRM entities** to also compare the `fields` bag using the numeric-string-tolerant comparator we already have. The `IFieldDiffer<T>` port is a clean extension point (`src/subsystems/sync/protocols/field-diff.ts`). Wire a `CrmFieldDiffer` per entity. Pro: explicit. Con: yet-another-layer.
- **B) Sink does its own EAV pre-write check** inside `upsertByExternalId`: before calling `FieldValueService.upsertFieldsTransactional`, fetch + compare. Skip the EAV write when equal. Pro: localized; matches today's behavior. Con: bifurcated diff (orchestrator handles columns; sink handles EAV).

Recommend **A** for architectural cleanliness — the diff seam is exactly the right place for "did anything change" logic. But B is acceptable if the spec reviewer prefers minimal new wiring. Specifier should make the call.

### 2. Change sources (`IChangeSource<T>`, one per provider × entity type)

For HubSpot polling: three concrete classes (one per entity type), each wrapping `HubSpotCrmAdapter.sync(creds, entityType, cursor)`. Each class:

- Has a `label` like `'hubspot-poll-opportunity'`
- Implements `listChanges(subscription)` as an async iterator that:
  - Reads `subscription.cursor` (cast to the strategy's internal cursor shape)
  - Calls the adapter once (current single-page implementation), or paginates if `hasMore` (deferred unless trivial)
  - Yields one `Change<T>` per record with `source: 'poll'`, no `dedupKey`, no `providerChangedFields`
  - Each `Change.cursor` carries the watermark advancement (`max(lastModifiedAt)`) — `ExecuteSyncUseCase` persists whatever the iterator last yielded

For Salesforce polling: analogous three classes. The Salesforce adapter exists but is structurally similar.

### 3. Orchestrator (CRM-specific wrapper)

`ExecuteSyncUseCase<T>` runs ONE entity type per invocation. CRM needs to sync multiple entity types in a topo-sorted order, plus the `opportunity_contact` association post-pass, plus the typed CRM lifecycle events at the right boundaries.

Create `CrmSyncOrchestrator` (NOT a use case under `use-cases/` — it's a per-invocation composer). Responsibilities:

```ts
class CrmSyncOrchestrator {
  async execute(input: { integrationId, userId, provider, rootRunId }): Promise<CrmSyncResult> {
    // 1. Emit crm_sync_started (with rootRunId in metadata for the correlation drawer)
    // 2. Topo-sort CRM_ENTITY_GRAPH → ['account', 'contact', 'opportunity']
    // 3. For each entity type:
    //    a. Ensure sync_subscriptions row exists for (integrationId, adapter='crm-sync', domain=entityType)
    //       via CrmSubscriptionSeeder; capture subscription.id
    //    b. Build IChangeSource<T> from registry (provider × entityType)
    //    c. Build ISyncSink<T> for entity type
    //    d. Call ExecuteSyncUseCase<T>.execute({ subscription, source, sink, differ, recorder, cursors, loopback, action: 'poll', provider, integrationId, userId })
    //    e. For each `created`/`updated` outcome in the result.counts, emit crm_entity_persisted
    //       (See "Event emission reconciliation" below for how to wire this without re-deriving the count.)
    // 4. Run association post-pass (opportunity_contact) using the existing logic from sync-crm-entities.use-case.ts
    // 5. Emit crm_sync_completed with totals + cursor + durationMs
    // 6. On any throw, emit crm_sync_failed
  }
}
```

**Event emission reconciliation:**

`ExecuteSyncUseCase` already records `sync_run_items` with `operation` field (`'created' | 'updated' | 'deleted' | 'noop' | 'noop_loopback'`). The CRM orchestrator can either:
- **Read back** the items it just wrote and emit `crm_entity_persisted` for non-noop entries
- **Have the sink emit** `crm_entity_persisted` directly inside `upsertByExternalId` (simpler — sink is the only thing that knows when a real write happened)

Recommend the second option: inject `TypedEventBus` into each sink and emit `crm_entity_persisted` from inside `upsertByExternalId`. Same place that does the EAV dual-write. Atomic with the data write. This means the orchestrator only emits the run-level lifecycle events (`crm_sync_started`/`completed`/`failed`); per-entity persistence events come from sinks.

### 4. Subscription seeder

`sync_subscriptions` rows are subscription-addressed: `ICursorStore` reads/writes by `subscription.id`. The orchestrator needs a row per `(integrationId, adapter='crm-sync', domain=entityType, externalRef=null)` to get a subscription id. Most syncs hit existing rows; first sync per integration creates them.

Implementation: `CrmSubscriptionSeeder.ensure(integrationId, entityType): Promise<SyncSubscription>` that does check-then-create. Use `SyncSubscriptionRepository.findByIntegrationIdAndAdapterAndDomain(integrationId, 'crm-sync', entityType)`. Idempotent.

**`adapter='crm-sync'` namespacing:** the existing `sync_subscriptions` table has zombie rows from the dead `ExecuteSyncUseCase` legacy path with `adapter='hubspot-poll'` and a different cursor shape (`{lastModifiedDate: ISO}` vs the new path's `{[entityType]: ISO}`). Using `adapter='crm-sync'` for the new rows guarantees the seeder won't pick up the zombies. After cutover, the zombies can be deleted in a tidy-up pass.

### 5. CursorStore — already exists

`PostgresCursorStore` (`src/subsystems/sync/backends/postgres-cursor.store.ts`) is the cursor backend. It implements `ICursorStore` against `SyncSubscriptionService`. Just inject it. `MemoryCursorStore` exists too if needed for tests — verify before re-creating.

### 6. Loopback — already supported

`ExecuteSyncUseCase` accepts `loopback?: ILoopbackFingerprintStore` as an optional input. The CRM orchestrator passes the existing `StubLoopbackFingerprintStore` (or future `RedisLoopbackFingerprintStore`) through. No changes to loopback semantics needed.

---

## Migration plan

Tight sequencing — each step independently shippable, verifiable, and reversible. Echo-back gate before each step per `memory/feedback_echo_back_guard.md`.

**Step 1 — Sinks first (no behavior change yet).** Implement `OpportunitySink`, `AccountSink`, `ContactSink` as `ISyncSink<TCanonical>`. Add unit tests with mocked services. Don't wire them in yet. ✅ green tests.

**Step 2 — Change sources.** Implement HubSpot poll change sources for opportunity, account, contact. (Salesforce can come second — the user has been actively testing HubSpot.) Don't wire them in yet. ✅ green tests.

**Step 3 — `CrmSubscriptionSeeder`.** Idempotent ensure-row helper. Unit test. ✅ green tests.

**Step 4 — `CrmSyncOrchestrator`.** Composes the above + `ExecuteSyncUseCase` per entity. Emits the 3 run-level events. Unit test with mocked ExecuteSyncUseCase. ✅ green tests.

**Step 5 — Wire it.** Update `crm-sync.factory.ts`: instead of building `SyncCrmEntitiesUseCase`, build `CrmSyncOrchestrator`. Register the new providers in `crm.module.ts`. Update `crm-sync.job.ts` if its return type narrows. Run `tsc --noEmit`. ✅ green build.

**Step 6 — Live validation (the same procedure used 2026-04-25 morning):** start `pts dev`. Ensure backend is on `:9100` and the HubSpot integration `76968350-56a8-4d61-9579-80e712031cb0` is connected (or whichever id is current — verify via `GET /dev/status`). Run two syncs back-to-back; the second is the true no-op. Expected:

```
T0=$(date -u +%Y-%m-%dT%H:%M:%SZ)
curl -X POST http://localhost:9100/crm/integrations/76968350-56a8-4d61-9579-80e712031cb0/sync
sleep 8
curl -X POST http://localhost:9100/crm/integrations/76968350-56a8-4d61-9579-80e712031cb0/sync
sleep 8
curl -s "http://localhost:9100/api/observability/events?since=$T0&limit=500" \
  | jq '.items | group_by(.type) | map({type:.[0].type, count:length}) | sort_by(-.count)'
```

✅ result: ≤4 events total across both syncs (`crm_sync_started` ×2 + `crm_sync_completed` ×2). Anything else means we regressed.

**Step 7 — Cursor persistence verification.** After Step 6:
```sql
SELECT integration_id, adapter, domain, cursor, last_sync_at
  FROM sync_subscriptions
  WHERE adapter = 'crm-sync' AND integration_id = '76968350-56a8-4d61-9579-80e712031cb0'
  ORDER BY domain;
```
Should show 3 rows (account, contact, opportunity), all with non-null `cursor`, `last_sync_at` recently updated. **Restart `pts dev`. Fire one sync. Expect ≤2 events** (because cursor survived restart). This is the proof the stub is gone.

**Step 8 — `sync_runs` audit verification.** After Step 6:
```sql
SELECT id, entity_type, status, records_found, records_processed, started_at
  FROM sync_runs
  WHERE started_at >= now() - interval '5 minutes'
  ORDER BY started_at DESC;
```
Should show new rows for both syncs (3 entity types per sync = 6 rows total). All previous rows from 2026-04-21 are zombies — leave them, they're harmless; tidy-up is out of scope.

**Step 9 — Delete the dead code** listed in "Goal state → What gets deleted" above. Re-run `bun test` + `tsc --noEmit`. ✅ green.

**Step 10 — Update CLAUDE.md.** Remove the `StubSyncSubscriptionStore` line from the "What's Stubbed" table. Note that `sync_runs` is now wired into the production path. Update the brief if it references the old `SyncCrmEntitiesUseCase` directly.

**Cutover risk:** there's no flag — flip is atomic. Mitigation is the live validation in Steps 6/7/8 before deleting old code in Step 9. If anything regresses, the old code is still in git history and the change is one revert.

---

## Test plan

### Unit tests

- `OpportunitySink.test.ts` / `AccountSink.test.ts` / `ContactSink.test.ts` — for each: noop case, create case, update case, delete case, EAV-only-change case, FK-resolution case (parent account in same run), tx-rollback-on-failure case.
- `HubSpotPollOpportunityChangeSource.test.ts` (and account/contact analogues) — mock the adapter, verify the iterator advances cursor correctly, source/dedupKey/providerChangedFields fields are set right.
- `CrmSubscriptionSeeder.test.ts` — first call creates row, second returns existing.
- `CrmSyncOrchestrator.test.ts` — mock `ExecuteSyncUseCase`, verify event emission order, topo sort, error path emits `crm_sync_failed`.

### Live validation (mandatory before merge)

The exact procedure from Steps 6/7/8 above. Run from a fresh worker process. Capture the actual jq output and paste in PR description as evidence.

### Regression coverage

Make sure the existing `sync-crm-entities.e2e.test.ts` continues to pass — or replace it with an equivalent end-to-end test against the new orchestrator. If it tests integration with a real DB, port the assertions to the new path.

---

## Acceptance criteria

The spec is done when all of these hold:

1. `pts dev` running, two consecutive syncs against the seed HubSpot portal produce **≤4 events total** (`crm_sync_started` ×2 + `crm_sync_completed` ×2). No `crm_entity_persisted`, no `<entity>.updated`, no `<entity>.field_changed`, no `field_value.*`.
2. After **restarting workers**, one sync produces **≤2 events** (cursor survived restart). This is the cardinal stub-elimination proof.
3. `sync_runs` table has **new rows** for the syncs from #1 and #2. Each has `status='success'` or `status='no_changes'`.
4. `sync_run_items` table has rows with `operation='noop'` for the entities the sync touched. Diff captured in `changed_fields` validates against `FieldDiffSchema`.
5. **A real change in HubSpot** (touch one deal's name; sync) produces:
   - 1 `crm_sync_started`
   - 1 `crm_entity_persisted` for the touched record
   - 1 `opportunity.updated` from `BaseService.update`
   - ≥1 `opportunity.field_changed` for the column that changed
   - 1 `crm_sync_completed`
   - 1 new `sync_run_items` row with `operation='updated'` and `changed_fields={name: {from, to}}`
6. `bun test` is green. `bun x tsc --noEmit` is clean. No new biome warnings.
7. Files listed in "Goal state → What gets deleted" no longer exist on the branch.
8. CLAUDE.md "What's Stubbed" table no longer lists `StubSyncSubscriptionStore`.

---

## Out of scope (separate specs / followups)

- **Replace `StubLoopbackFingerprintStore` with a Redis backend.** Single-process worker topology means the stub works in current dev — it's a multi-process correctness gap, not a today problem. Spec separately. ioredis is already in `package.json`.
- **Replace `InMemoryOAuthStateStore` with a Redis backend.** Same reasoning — single backend instance in current topology. Spec separately.
- **Tidy zombie rows** from the legacy `ExecuteSyncUseCase` path (`adapter='hubspot-poll'` rows in `sync_subscriptions`, plus the legacy `sync_runs`/`sync_run_items` rows from before this convergence). Harmless, can be deleted in a tidy-up PR.
- **Migrate the `opportunity_contact` association sync** to a sink-shaped abstraction. Currently lives as a separate post-pass. Defer — associations cross two entities and don't fit `ISyncSink<T>` cleanly without subsystem extension.
- **CDC + webhook change sources** for HubSpot/Salesforce. Not blocking; the convergence in this spec is what unblocks them later.
- **Upstream codegen-patterns#219 `tier: audit`** for `crm_sync_started/completed`. When merged, the no-op floor drops from 2 → 0 (events become bridge-inert). This spec doesn't depend on it.
- **EAV diff comparator extraction.** Today's numeric-string tolerance helper in `entity-sync-ports.ts` lands in the sink (option B) or as a `CrmFieldDiffer` (option A). Not extracted to subsystem in this spec.
- **`SyncCrmEntitiesUseCase`-style bespoke orchestrator pattern as upstream extension point.** If after this spec we hit a third consumer that needs the same wrapping shape, propose it then per ADR-14 / build-first-extract-later. Don't pre-design.

---

## Notes for the implementing agent

- **You have been delegated this spec.** A previous session (2026-04-25 morning) completed the user-facing event-volume fix locally and wrote this spec to do the structural follow-up properly. The local fix is uncommitted; you may commit it as a precursor PR if useful, OR fold its replacement into your branch since the new sink will subsume the same behavior. Confirm with the user before deleting the local persistence-diff change without a replacement landing.
- **Run `pts dev` yourself** — backend on `:9100`, frontend on `:4000`, postgres on `:6432`. The user has confirmed they're delegating runtime ownership to you.
- **HubSpot integration id pinned for the seed portal:** `76968350-56a8-4d61-9579-80e712031cb0`. If absent, run `bun scripts/hubspot-seed.ts` per `.claude/skills/hubspot/SKILL.md`.
- **Worker stdout** during `pts dev` is piped (not a file). If you need diagnostic logging during development, write to `/tmp/dealbrain-{whatever}.log` from the code (Bun.write); the conversation that wrote this spec used that pattern. Strip the diagnostics before committing.
- **Echo-back guard** (`memory/feedback_echo_back_guard.md`): before your first file write, restate the branch name and commit-message intent. The user catches drift this way.
- **Design loop discipline** (`memory/feedback_design_loop_pattern.md`): if reviewing this spec uncovers structural gaps, flag them as findings, don't paper over with READY-WITH-FIXES.
- **Don't touch upstream codegen-patterns** in this spec. The whole point is consuming what's shipped, not adding to it.
