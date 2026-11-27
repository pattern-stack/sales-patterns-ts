# Sync Engine Protocols — Architecture Plan

**Date:** 2026-04-19
**Status:** Draft — pending Phase 0 smoke signal before Phase 1 build
**Author:** Claude (design) + Doug (architecture direction)
**Related:**
- [CRM Sync Engine Overhaul](2026-04-16-crm-sync-engine-overhaul.md) — the CRM-specific sync that this generalizes
- [Post-Epic Roadmap](2026-04-19-post-epic-roadmap.md) — absorbs Stacks E–K
- [ADR-0002 — Change Source Unification](../docs/adr/ADR-0002-change-source-unification.md)
- [ADR-0003 — Sync Run Audit Model](../docs/adr/ADR-0003-sync-run-audit-model.md)

---

## What We're Building

A generic sync engine — one orchestration, many adapters — that subsumes the CRM-specific pipeline built in April 2026 and extends cleanly to every future integration (Gmail, Calendar, Gong, Slack, HubSpot, etc.).

Core claim: **every external-system integration repeats the same five-step dance** — detect changes upstream, diff against local state, apply the change, record what changed, emit an event. What varies per provider is step 1. Steps 2–5 are pure machinery and belong in one shared orchestrator.

The current CRM sync handles this once for Salesforce. Without this spec, every future integration reinvents it. With it, new integrations become "implement one `IChangeSource<T>`."

---

## Architectural Decisions

### 1. `IChangeSource<T>` — one data-extraction port for all modes

Three detection modes exist in the wild: polling (`WHERE modified > cursor`), CDC streaming (provider pushes replay-addressable events), and webhooks (provider POSTs per change). They differ in timing, dedup, and ack semantics — **but not in the shape of "what changed."**

We unify the port. Each strategy implements:

```ts
interface IChangeSource<T> {
  listChanges(subscription: SyncSubscription): AsyncIterable<Change<T>>;
}

interface Change<T> {
  externalId: string;
  operation: 'created' | 'updated' | 'deleted';
  record: T;                              // canonical — adapter handles mapping
  cursor: unknown;                        // typed within adapter; opaque at the seam
  source: 'poll' | 'cdc' | 'webhook';     // provenance for debugging + SyncRun.action
  dedupKey?: string;                      // CDC replay_id / webhook event_id when available
  providerChangedFields?: string[];       // CDC-only hint; skips deep-equal when present
}
```

**Strategies stay typed and mode-specific.** `SalesforcePollStrategy`, `SalesforceCdcStrategy`, `GmailHistoryStrategy`, `CalendarSyncTokenStrategy` each own their scheduling, retry, rate limit, credential refresh, and (for webhooks) inbound staging. They share `IChangeSource<T>` as the seam with the orchestrator — nothing more.

See [ADR-0002](../docs/adr/ADR-0002-change-source-unification.md) for the full compromise analysis vs separate Poller/CDC/Webhook ports.

### 2. `ExecuteSyncUseCase<T>` — one orchestrator for every sync

```ts
class ExecuteSyncUseCase<T> {
  async execute(subscription: SyncSubscription, source: IChangeSource<T>) {
    const run = await this.runLog.start(subscription, source.label);
    try {
      for await (const change of source.listChanges(subscription)) {
        if (await this.loopback.isEchoOfOwnWrite(change)) continue;
        const diff = await this.differ.diff(change);
        if (diff === 'noop') continue;
        await this.sink.applyByExternalId(change.record);
        await this.runLog.recordItem(run, change, diff);
        await this.events.emit(change, diff);     // after-commit
        await this.cursors.advance(subscription, change.cursor);
      }
    } finally {
      await this.runLog.complete(run);
    }
  }
}
```

Written once, used by every strategy. This is where the diff/audit/loopback/event plumbing lives.

### 3. Adapter stays EAV-ignorant; use case routes the `fields` bag

Adapter returns `Change<{ ...canonicalCore, fields: Record<string, unknown> }>`. It knows provider field names and canonical core mapping. It does **not** know about `field_definitions`, `field_values`, or EAV.

The use case composing `EntityService + FieldValueService` splits `{ fields, ...core }` at the sink. Same pattern as existing ADR-13-revised — extended so every integration uses it, not just CRM.

### 4. Structured `FieldDiff` on every `SyncRunItem`

```ts
changed_fields jsonb := {
  stage_name: { from: "Prospecting", to: "Closed Won" },
  amount:     { from: 120000, to: 180000 }
}
```

First-class, not freeform `data: jsonb`. Queryable ("when did this opp become Closed Won?"), event-rich (change events carry the diff for consumers), auditable.

See [ADR-0003](../docs/adr/ADR-0003-sync-run-audit-model.md).

### 5. Inbound + outbound on the same primitive

`SyncRun.direction: 'inbound' | 'outbound'`. Outbound writebacks go through a sibling `ExecuteWritebackUseCase` with the same structure — writes to the same `sync_runs` + `sync_run_items` tables. Loopback fingerprint is recorded on outbound, matched on inbound. One audit model; two directions.

### 6. `SyncSubscription` owns the cursor

Scoped by `(integration, adapter, domain, optional externalRef)`. Per-subscription cursor lives on the subscription row as `jsonb`. Supports multiple active cursors per integration (e.g. per-opportunity Gong transcript polling).

### 7. Per-mode thin wrappers, not per-mode orchestrators

```ts
// Poll: cron-triggered
@Cron('*/5 * * * *')
async runCrmPoll() {
  for (const sub of await this.subscriptions.enabledFor('salesforce-poll')) {
    await this.executeSync.execute(sub, this.salesforcePollStrategy);
  }
}

// Webhook: ack-fast, drain async
@Post('/webhooks/salesforce-cdc')
async onCdcEvent(@Body() body) {
  await this.inbound.enqueue('salesforce-cdc', body);   // <50ms ack
  return { ok: true };
}
@Cron('*/30 * * * * *')
async drainCrmCdc() {
  for (const sub of await this.subscriptions.enabledFor('salesforce-cdc')) {
    await this.executeSync.execute(sub, this.salesforceCdcStrategy);
  }
}
```

Scheduling + ack live at the edges. Business logic is shared.

### 8. CDC / webhook inbound staging — deferred

Webhook handlers should ack fast and process later. That needs an inbound staging table with `replay_id`/`event_id` dedup, status tracking (`received` → `processing` → `completed|failed|skipped`).

V1 built `sync_cdc_events` for this. Generic shape is "job-run-artifact" — upstream codegen-patterns discussion (MEMORY: post-epic roadmap). **Defer the concrete design.** Phase 1 is polling-only; CDC/webhooks come online after the job-run-artifact primitive lands or we decide to ship a sync-specific staging table as a subsystem fallback.

---

## Layered Structure

```
Strategies (typed, per-provider, per-mode)
  SalesforcePollStrategy : IChangeSource<CanonicalOpportunity>
  SalesforceCdcStrategy  : IChangeSource<CanonicalOpportunity>
  GmailHistoryStrategy   : IChangeSource<CanonicalEmail>
  CalendarSyncTokenStrategy : IChangeSource<CanonicalEvent>
         ↓ implements IChangeSource<T>

Sync Engine (generic, shared)
  ExecuteSyncUseCase<T>        ← inbound orchestrator
  ExecuteWritebackUseCase<T>   ← outbound orchestrator
  SyncRunRecorder              ← run + item audit
  ILoopbackFingerprintStore    ← own-write suppression
  ICursorStore                 ← subscription-cursor persistence
  IFieldDiffer<T>              ← deep-equals / zod-aware
         ↓ writes to

Persistence (new tables)
  sync_subscriptions (cursor owner)
  sync_runs          (run-level audit)
  sync_run_items     (per-record audit with changed_fields)
```

---

## Phase Plan

### Phase 0 — smoke-test visibility (parallel with spec review)

**~30 min, zero persistence.**

`scripts/sync-now.ts` snapshots DB state before, runs sync, reads after, prints:

```
Updated 2 opportunities:
  006gL00000IsWAJQA3 Pinnacle Solutions
    stage_name: "Prospecting" → "Closed Won"
  006gL00000IsWAXQA3 United Oil & Gas Corp.
    amount: 450000 → 500000
```

Unblocks SFDC smoke testing immediately. Not production path; proves the concept and doesn't prejudge Phase 1 shape.

### Phase 1 — CRM-scoped proof (~1 day)

- New entity YAMLs under `entities/` — `sync_subscription.yaml`, `sync_run.yaml`, `sync_run_item.yaml` (each with `family: base`)
- `SalesforcePollStrategy` implementing `IChangeSource<CanonicalOpportunity>` (+ Account, Contact)
- `ExecuteSyncUseCase<T>` in `src/modules/crm/sync/` (not subsystem yet)
- `SyncRunRecorder` service
- Loopback fingerprint + cursor stores replace the `Stub*` classes with real implementations (in-memory for dev, postgres-backed for persistence)
- `scripts/sync-now.ts` becomes a thin wrapper invoking the use case
- First-run outputs reveal diffs end-to-end

**Gate to Phase 2:** Phase 1 orchestrator reused unchanged by integration #2.

### Phase 2a — local subsystem extraction (~1 day, after integration #2 lands)

- Hoist primitives from `src/modules/crm/sync/` to `src/subsystems/sync/`
- Protocol → Backend → Factory split matching codegen-patterns convention
- Redis-backed fingerprint store (replaces in-memory)
- Postgres-backed cursor + run-log stores (replaces dev backends)
- Wiring via `patterns.yaml`:
  ```yaml
  subsystems:
    sync:
      cursor_store: postgres
      fingerprint_store: redis
      run_log: postgres
  ```

### Phase 2b — upstream contribution (gate: Patterns RFC converged + 2 integrations using the subsystem)

- PR to codegen-patterns: new `subsystems/sync/` alongside events/jobs/cache/storage/analytics
- YAML flag `syncable: { source, detection, diff, emit_events }` — codegen emits the strategy-binding module per entity
- Eventually a `patterns: [Sync]` library primitive once App-Defined Patterns land
- v2 migrates to `@pattern-stack/codegen`-provided sync subsystem; local subsystem/ deletes

### Phase 3+ — integration rollout

Each new integration (Gmail/Calendar/Gong/Slack/HubSpot) implements one or more `*Strategy`, **zero orchestration code.**

### Phase 4 — CDC + webhook flows online

When the first CDC or webhook source lands, finalize inbound staging (either plug into job-run-artifact primitive if upstream shipped it, or ship `sync_inbound_events` as a subsystem-local fallback).

---

## What Changes vs. Current CRM Sync

| Concern | Today | After Phase 1 |
|---|---|---|
| `SyncCrmEntitiesUseCase` | Bespoke CRM orchestration (~600 LOC) | ~20-line composer wiring strategy + generic `ExecuteSyncUseCase` |
| `StubSyncSubscriptionStore` | In-memory, resets per process | Real `sync_subscriptions` table; cursor persists |
| `StubLoopbackFingerprintStore` | In-memory | Redis-backed (Phase 2a) |
| Change detection | Polling-only, hardcoded `SALESFORCE_CORE_FIELDS` | Strategy-owned; field resolver consumes `field_definitions` |
| Sync visibility | `console.log` counts | `sync_runs` + `sync_run_items` with structured `changed_fields` |
| Re-running sync | Full-table upsert, no audit | Incremental via persistent cursor; every diff audited |
| Soft-delete detection | Not handled | Full-sweep reconciliation job (scheduled) |

---

## What Changes vs. V1 (the previous app)

V1 built similar primitives in `domain/sync/` and `applications/use-cases/sync/` — credit for shape borrowed heavily. Deliberate divergences:

- `IChangeSource<T>` unifies v1's separate `IEntityPoller` + `SyncCdcEvent`-staged + (implicit webhook) paths. See [ADR-0002](../docs/adr/ADR-0002-change-source-unification.md).
- Adapters return canonical `T`, not raw `PollRecord`. Canonical mapping happens in the adapter, not in a separate `ISyncFieldResolver`. EAV routing stays in the use case (ADR-13-revised).
- Structured `FieldDiff` replaces freeform `SyncRunItem.data: jsonb`.
- `operation` replaces `changeType` (HTTP-verb clarity).
- Subsystem extraction target (Phase 2a+) — v1 kept this in the app domain; we target reusable primitives.

Adopted wholesale from v1:
- `SyncRun` / `SyncRunItem` / `SyncSubscription` entity shapes
- `SyncRun.direction: inbound | outbound` + `action` provenance
- `SyncRunRecorder` wrapper pattern
- `adapter-domains.ts` registry (already ported)

---

## Open Questions — Phase 1 Build

1. **Field resolver location** — per-integration (co-located with adapter) or generic subsystem primitive? Taking "per-integration" as default unless pushback arrives; resolver becomes a subsystem primitive in Phase 2a only if the second integration's resolver is structurally identical to CRM's.
2. **Soft-delete signal** — SFDC polling doesn't emit deletes. Phase 1 leaves this unaddressed; Phase 2+ adds a reconciliation sweep (periodic full-list from provider; soft-delete locals missing from the result). Question to resolve in Phase 1 build: is the sweep a separate scheduled job, or a parameter on `ExecuteSyncUseCase`?
3. **Event emission — in Phase 1 or 2?** Phase 1 could emit console events; real event-bus wiring (via codegen's events subsystem) is already available. Default: wire the real bus in Phase 1 and have the orchestrator emit `${entity}.${operation}` with diff payload.

---

## Out of Scope

- Sync run UI / observability dashboard — separate piece of work, consumer of `sync_runs`
- Outbound writeback of custom fields beyond what v1 supported
- Replay-from-run-item (point-in-time rewind) — possible on this data model but not on the roadmap
- Multi-tenant partitioning within a single run — not needed at current scale

---

## Path to Upstream

Build here, extract there. Phase 2b trigger = "two v2 integrations using the sync subsystem without modifying it." Until then, every integration we ship here sharpens the contract. The PR upstream becomes "here's a sync subsystem battle-tested in two consumers; pair with `syncable:` YAML flag." That PR is tractable only after Phase 2a's local subsystem has proven shape.

The spec + ADRs ship as part of that upstream PR's explanatory material.
