# Upstream Adoption Plan — Hoisting + Events/Jobs Integration

**Date:** 2026-04-21
**Status:** Planning — not yet executing
**Owner:** Doug + Claude
**Related:** `docs/post-crm-sync-followups.md`, `docs/stack-3-hubspot-adapter-findings.md`, `docs/stack-4-outbound-findings.md`, upstream `@pattern-stack/codegen` ADR-008 / ADR-022 / ADR-031

---

## TL;DR

1. **We're owners + contributors, not downstream consumers.** Upstream issues #59 (auth) and #60 (sync subsystem) are open, waiting for OUR extracts to land as PRs. "Adoption" = "consume what we shape." Bug fixes flow both ways.
2. **CRM is more centralized than it looks.** The `ICrmPort` + canonical models + entity graph are 100% domain-centralized; provider adapters are thin. ~22% of CRM-adjacent code already lives in provider-agnostic subsystems (`src/subsystems/{auth,sync}/`).
3. **Patterns primitive is gated on RFC** (`feat/patterns-primitive` branch, ADR-031). Until that lands, the `CrmEntity` Pattern stays in-repo. Auth + sync subsystems do NOT need Patterns and can hoist independently.
4. **Events + Jobs Phase 1 is shipped upstream** (15 PRs merged 2026-04-20). We adopt now — and we own polish issues + the next phase.
5. **The Event-to-Job Bridge (ADR-023) is greenfield.** Referenced as "Phase 2" in ADR-022 but no spec written. Given this app is the canonical use case (sync run + outbound write + webhook ingest all need bridging), we're the natural author. Material new upstream IP we'd contribute.
6. **Recommended sequence:** Events install + B7 emit (1 day) → Jobs install (3-5 days) → write ADR-023 + bridge implementation (1 week) → migrate sync orchestration to jobs through the bridge (1 week) → close upstream issues #59 + #60.

---

## Part 1 — Current Abstraction Inventory

Three tiers, recapping the answer from the prior turn:

### Tier 1 — Upstream `@pattern-stack/codegen` (zero CRM-specific code)

Generic family base classes (synced/activity/knowledge/metadata/base), codegen templates, behaviors, EAV templates. Nothing CRM. Intentional — Patterns RFC is the gate.

### Tier 2 — `src/subsystems/` (provider-agnostic, hoisted, ~22% of code)

| Subsystem | Files | What it abstracts | Upstream-ready? |
|---|---|---|---|
| `subsystems/auth/` | 9 | OAuth2 refresh template, AES-256-GCM encryption, IAuthStrategy/IEncryptionKey/IOAuthStateStore protocols | YES — Gate-1 findings doc, blocked on Patterns RFC |
| `subsystems/sync/` | 10 | IChangeSource/ICursorStore/IFieldDiffer/ISyncSink protocols + ExecuteSyncUseCase + DeepEqualDiffer + PostgresCursorStore | YES — HS-9 findings, same gate |

### Tier 3 — `src/modules/crm/` (CRM-domain-specific, 68 files)

Internally centralized — one canonical port, one canonical model, one entity graph. Providers are thin adapters. See the prior turn's table for the breakdown.

**Centralization score:** very high WITHIN the CRM domain. Hoist score: 22% out of CRM. Upstream score: 0%.

---

## Part 2 — Hoisting Plan (when, what, in what order)

### Hoist-ready NOW (no Patterns dependency)

These could go upstream as plain TypeScript packages without needing the Patterns primitive:

1. **`@pattern-stack/auth`** — `OAuth2RefreshStrategy` + `withAuthRetry` + `IEncryptionKey` + `EnvEncryptionKey`. Generic OAuth2 code; no entity coupling. Findings doc: `docs/gate-1-auth-extraction-findings.md`.
2. **`@pattern-stack/sync`** — `ExecuteSyncUseCase` + protocols + `DeepEqualDiffer` + `PostgresCursorStore`. Generic poll-and-sink pipeline; no CRM coupling. Findings doc: `docs/stack-3-hubspot-adapter-findings.md`.

These are independently useful for transcripts, calendar sync, file sync — anything that polls and persists.

**Risk:** premature extraction. We have exactly 2 consumers each (SFDC + HubSpot for both). One more consumer (e.g., transcripts) would harden the contracts. The "build first, extract later" principle (memory `feedback_build_first_extract_later.md`) argues for waiting for the third use case.

### Hoist-blocked on Patterns RFC

These need the App-Defined Patterns primitive (ADR-031, `feat/patterns-primitive` branch) before they can be packaged as composable archetypes:

1. **`CrmEntity` Pattern** — bundles synced family + EAV dual-write + canonical-model serialization + ICrmPort registration. The hand-written `OpportunityRepository extends CrmEntityRepository<T>` work in this repo is the prototype.
2. **`ICrmPort` itself as a Pattern** — `Pattern.composes('hexagonal-port', 'multi-provider-registry', 'auth-required')`. Stable, 2 implementations, extraction-ready per HS-9.
3. **Canonical model bundle** — Opportunity/Contact/Account + entity graph + stage state mapping as a composable Pattern.

**Watch:** `feat/patterns-primitive` branch (commit `c6c9332`) and ADR-031 (`feat/patterns-adr` branch). When merged, we get a concrete consumer-extensible primitive. Until then, `src/modules/crm/` stays as it is.

### Not for hoisting (CRM-domain-specific, stays here)

- `suggestCanonicalState` — heuristic, weak (see prior turn's analysis), needs onboarding flow before it's worth abstracting.
- `CRM_ENTITY_GRAPH` — domain knowledge, not infrastructure.
- Per-provider adapter/client/auth-strategy code — the leaf adapters in the hex pattern, by definition not generic.

---

## Part 3 — Upstream Events + Jobs (Phase 1 is shipped)

### What landed on `codegen-patterns/main` (2026-04-20)

15 PRs merged in one day. Both subsystems moved from "ADR-008 sketch" to "scaffolded, tested, multi-tenant, pool-aware, generated from YAML."

#### Events subsystem (8 files in `runtime/subsystems/events/`)

```
event-bus.protocol.ts          — IEventBus (publish/publishMany/subscribe)
event-bus.drizzle-backend.ts   — Outbox via domain_events table, polling drain
event-bus.memory-backend.ts    — Test double, pool-aware
event-bus.redis-backend.ts     — Pub/sub fanout
domain-events.schema.ts        — table with pool, direction, tenant_id (EVT-1)
events.module.ts               — EventsModule.forRoot({ backend })
events.tokens.ts               — EVENT_BUS = Symbol('EVENT_BUS')
index.ts
```

Plus generated artifacts (EVT-2 → EVT-8):
- `events/*.yaml` — declarative event definitions per file
- Generated `AppDomainEvent` typed union, `eventRegistry`, `TypedEventBus` facade
- `direction: inbound | change | outbound` routes events to reserved pools (`events_inbound`, `events_change`, `events_outbound`)
- Multi-tenancy opt-in via `events.multi_tenant: true`
- `bun codegen subsystem install events` Hygen scaffold (EVT-8)

#### Jobs subsystem (rewritten per ADR-022)

The old `IJobQueue` 4-method protocol (memory/drizzle/redis/bullmq backends) was **deleted**. Replaced with a domain-modeled job orchestrator:

```
job-orchestrator.protocol.ts   — IJobOrchestrator (start/cancel/replay)
job-run-service.protocol.ts    — IJobRunService (listForScope/cancelForScope/...)
job-step-service.protocol.ts   — IJobStepService (recordStep/findStep)
job-orchestration.schema.ts    — job, job_run, job_step tables (hierarchy, scope)
job-orchestrator.drizzle-backend.ts — claims via FOR UPDATE SKIP LOCKED
job-handler.base.ts            — JobHandlerBase + @JobHandler decorator + JobContext
jobs-domain.module.ts          — JobsDomainModule.forRoot({ multiTenant? })
jobs-worker.module.ts          — JobWorkerModule (claim loop per pool)
```

Key design decisions (ADR-022):
- **Hierarchy** — `parent_run_id` + `ParentClosePolicy.Terminate | Cancel | Abandon`
- **Scope** — every job_run carries `scope: { entityType, entityId }` so "show all jobs for opportunity X" works
- **Pools** — workers claim from named pools (`crm_sync`, `events_inbound`, `batch`, `interactive`, etc.); slow handlers don't starve fast ones
- **Memoized steps** — `ctx.step('fetch_remote', async () => {...})` is idempotent on replay
- **Multi-tenancy opt-in** — `jobs.multi_tenant: true` enforces `tenantId` in service queries
- **Drizzle-only Phase 1** — BullMQ backend deferred to Phase 6+. Worth knowing because we don't get Bull Board out of the box.

Phase 1 deferred (Phase 2 work):
- Signals / wait (`ctx.waitFor()`) — ADR-025
- JobEvent observability — ADR-026
- Agent step kinds — ADR-027

---

## Part 4 — How Events + Jobs Fit What We've Built

### Where events naturally emerge in the existing CRM code

Comments and TODOs in our codebase already point at the event surface that's been wanting to exist:

| Site | What it should emit | Direction |
|---|---|---|
| `SyncCrmEntitiesUseCase` start | `crm.sync.started { integrationId, entityTypes, cursor }` | `change` |
| Per-entity persist (sink) | `crm.sync.entity.persisted { userId, entityType, internalId, externalId }` | `change` |
| `SyncCrmEntitiesUseCase` end | `crm.sync.completed { integrationId, counts, cursor, duration }` | `change` |
| Failure path | `crm.sync.failed { integrationId, entityType, error }` | `change` |
| `WriteCrmFieldUseCase.create/update` | `crm.outbound.write.completed` | `outbound` |
| HubSpot/SFDC webhook receiver (future) | `hubspot.webhook.received` / `salesforce.cdc.received` | `inbound` |
| EAV dual-write use case | `opportunity.field_changed` (per-field granularity) | `change` |

The "B7 deferred" event work in `docs/post-crm-sync-followups.md` is exactly this list. Adopting upstream Events lets us close that follow-up cleanly.

### Where jobs naturally emerge

| Current sync code | Becomes |
|---|---|
| `bun scripts/hubspot-sync-now.ts` (manually triggered) | Scheduled `JobOrchestrator.schedule('hubspot_sync', '*/5 * * * *')` per integration |
| `SyncCrmEntitiesUseCase` (procedural, unrecoverable mid-flight) | `@JobHandler` with `ctx.step('sync_account', ...)` per entity, replayable via `IJobOrchestrator.replay(runId)` |
| Per-entity sink (sequential in-process) | Child jobs spawned via `ctx.spawnChild('sync_entity', { type: 'opportunity' })` with `ParentClosePolicy.Cancel` |
| `SyncRunRecorderService` + `sync_runs` + `sync_run_items` tables | `JobRunService.listForScope({ scope: { entityType: 'integration', entityId } })` against `job_run` + `job_step` |
| `WriteCrmFieldUseCase` (currently called inline by smoke scripts only) | Outbound-event subscriber spawns a write job in the `events_outbound` pool |
| `StubLoopbackFingerprintStore` (in-memory) | Dedupe via `Job.dedupe_key` (built into job_run) |

The `sync_runs` / `sync_run_items` schema overlaps heavily with `job_run` / `job_step`. ADR-022 explicitly cites this app's style of "no hierarchy / no ownership" as the motivating pain point. We're literally the case study.

### Pool design for our domain

If we adopt the upstream pool model:

```yaml
# codegen.config.yaml
jobs:
  pools:
    crm_sync:           { concurrency: 4, description: "Inbound CRM polling" }
    crm_outbound:       { concurrency: 8, description: "Writes to CRM providers" }
    events_inbound:     { concurrency: 4, description: "Reserved — webhooks" }
    events_change:      { concurrency: 16, description: "Reserved — internal change fanout" }
    events_outbound:    { concurrency: 4, description: "Reserved — outbound bridge" }
    interactive:        { concurrency: 4, description: "User-triggered (UI exports, etc.)" }
```

Slow CRM writes won't stall change-event propagation; outbound webhooks won't queue behind a manual sync.

---

## Part 5 — Sequence (App-Side + Upstream Interleaved)

Because we're owners, every phase has both an **app-side** column (changes here in `sales-patterns`) and an **upstream** column (PRs/issues against `codegen-patterns`). Plan them together.

### Phase A — Adopt Events + Emit B7 (1 day)

| App-side (`sales-patterns`) | Upstream (`codegen-patterns`) |
|---|---|
| `pts codegen subsystem install events` (EVT-8 scaffold) | None — Phase 1 stable. File polish PRs as we hit issues. |
| Atlas migration: `domain_events` table | — |
| Wire `EventsModule.forRoot({ backend: 'drizzle' })` in `app.module.ts` | — |
| Declare events: `crm_sync_started.yaml`, `crm_sync_completed.yaml`, `crm_sync_failed.yaml`, `crm_entity_persisted.yaml` | — |
| `pts codegen gen-all` → typed `TypedEventBus` facade | — |
| Update `SyncCrmEntitiesUseCase` to emit at 4 sites | — |
| Smoke: run sync, query `domain_events`, assert events persisted | — |

**Validation gain:** we shake out the `subsystem install` workflow against a real consumer (this repo). Anything weird becomes an upstream fix PR.

### Phase B — Adopt Jobs Substrate (3-5 days)

| App-side | Upstream |
|---|---|
| `pts codegen subsystem install jobs` (JOB-6 scaffold) | Open polish PRs hit during install |
| Atlas migration: `job`, `job_run`, `job_step` tables | — |
| `JobsDomainModule.forRoot({ multiTenant: true })` + `JobWorkerModule.forRoot({ pools: [...] })` | — |
| Smoke `@JobHandler` proving enqueue → claim → step recording → completion | — |
| **Don't migrate sync yet** — substrate first | — |

### Phase C — Author ADR-023 (Event-to-Job Bridge) — Greenfield (1 week)

**This is the unique upstream contribution.** ADR-022 §"Phase 2" sketched it (one paragraph, 4 bullets):

> `IJobBridge`, `job_trigger` and `bridge_delivery` tables, cron scheduler loop, event-bus subscriber that matches triggers and enqueues runs. Depends on events-codegen for typed event references in trigger rules.

That's the entire upstream artifact today. We write the ADR.

| App-side | Upstream |
|---|---|
| Drive design via this app's use case (CRM sync trigger, outbound write trigger, webhook trigger) | **Author `docs/adrs/ADR-023-event-to-job-bridge.md`** |
| First `IJobBridge` consumer scaffold | **Open epic + child issues (BR-1..BR-N) following the JOB-1..8 / EVT-1..8 cadence** |
| Bind `crm.sync.completed` event → `notify_dependents` job (proof-of-life trigger) | **PR sequence: schema → protocol → backends → tests → scaffold → docs/skill** |
| Bind `crm.outbound.write.requested` event → `WriteCrmFieldJobHandler` | (same) |

**Open design questions for ADR-023 — to resolve in the spec:**
1. **Trigger declaration: YAML or in-code?** Events are YAML-declared (per EVT-2). Jobs are in-code (`@JobHandler`). Triggers naturally span both. Probably YAML in `triggers/*.yaml` referencing event types + job types declared elsewhere.
2. **Filter expressions.** Bind only when `event.payload.entityType == 'opportunity'`? CEL? Zod predicate? Hand-coded predicate functions?
3. **Idempotency.** A re-published event must not enqueue a duplicate job. `bridge_delivery` table tracks (event_id, trigger_id) pairs; idempotency_key on the job prevents dupes.
4. **Failure semantics.** Trigger handler errors — retry the bridge step or DLQ? Events stay in outbox regardless?
5. **Multi-tenancy.** `tenant_id` propagation from event to job — automatic copy or explicit map step?
6. **Per-pool routing.** Bridge writes jobs into the pool the job declares, but does the bridge LISTEN per-pool? Probably one bridge process subscribing to `events_*` pools, dispatching to any job pool.
7. **Scope inheritance.** When `crm.sync.completed { integrationId: 'X' }` triggers `notify_dependents`, does the new job inherit `scope: { entityType: 'integration', entityId: 'X' }` automatically?

We have unique signal on these because (a) we're the consumer, (b) we're authoring the protocol. Iterate the spec against real bind cases in this repo.

### Phase D — Migrate Sync Orchestration via Bridge (1 week)

**Now we use the bridge for real work.**

| App-side | Upstream |
|---|---|
| `SyncCrmEntitiesUseCase` → `SyncCrmEntitiesJobHandler extends JobHandlerBase` | — |
| Per-entity sink → `ctx.step('sync_account', ...)` memoized | — |
| `WriteCrmFieldUseCase` → `WriteCrmFieldJobHandler` triggered from outbound bridge | — |
| Schedule per-integration cron via `IJobOrchestrator.schedule()` | — |
| Replace `SyncRunRecorderService` callers with `IJobRunService.listForScope()` | — |
| Deprecate `sync_runs` + `sync_run_items` tables (no known consumers, drop) | — |
| Bridge bind: `crm.outbound.write.requested` → write job | Bridge integration tests in this repo become regression suite for upstream bridge backend |

After Phase D: CRM sync looks like every other workstream. Transcripts, calendar, files all get the same shape free.

### Phase E — Close upstream issues #59 + #60 (auth + sync hoisting) (parallel work, 3-5 days)

We're already overdue on these. They're open issues against `codegen-patterns` waiting for our extracts.

| App-side | Upstream |
|---|---|
| Re-verify `src/subsystems/auth/` is package-clean (no app imports leaking out) | **PR for #59** — package `runtime/subsystems/auth/` mirroring events + jobs structure. Findings doc → ADR draft. |
| Re-verify `src/subsystems/sync/` is package-clean | **PR for #60** — package `runtime/subsystems/sync/`. Same shape. |
| Update repo to import from upstream (when merged) | Land both, tag release, switch import paths here. |

**Doesn't depend on Patterns RFC.** These are plain subsystems following ADR-008's protocol/backend/factory pattern (same as events/jobs). Pattern primitive is for higher-order Patterns like `CrmEntity`.

### Phase F — Hoist `CrmEntity` Pattern when RFC lands (deferred)

Watch `feat/patterns-primitive` (commit `c6c9332`) + ADR-031. When merged:
1. Define `CrmEntity` Pattern in `src/patterns/crm-entity/` per ADR-14 (this repo's spec).
2. Migrate `OpportunityRepository extends CrmEntityRepository<T>` style hand-written bases to `Pattern.compose()` form.
3. PR upstream consumer demo for the `CrmEntity` Pattern.
4. Re-evaluate `ICrmPort` itself as a Pattern (HS-9 marked it extraction-ready).

---

## Part 6 — Risks + Open Questions

1. **Phase 1 maturity (lower risk for us than for downstream consumers).** Open polish PRs (F4, F11, F9+F10) and a TEST-SESSION-1 retrospective are in flight. As owners we expect to fix issues we hit, not work around them. Recommend installing against a specific upstream commit, opening fix PRs as we hit issues, then bumping when the fixes land. Standard ownership cadence.

2. **`subsystem install` workflow not yet exercised here.** EVT-8 / JOB-6 scaffold templates exist but we haven't run them in this repo. First adoption may surface integration friction with our `pts codegen` engine setup. We're the natural reporter + fixer.

3. **Schema migration tooling shift.** Upstream now requires Atlas, not `drizzle-kit push`. We currently use neither (codegen output ships Drizzle definitions; we sync schema by re-running codegen). Adopting subsystems means committing to Atlas for at least the subsystem schemas — sets precedent for the whole project. Worth a short ADR in this repo on whether we adopt Atlas project-wide or scope it to subsystems only.

4. **`SyncRunRecorderService` deprecation.** It writes to CRM-specific tables and any UI/analytics consumers would need updating. No known consumers today (sync run data only consumed by the recorder itself + the smoke output). Verify before drop.

5. **BullMQ deferral.** Upstream Phase 1 Jobs is Drizzle-backend-only. If we ever want Bull Board's UI or BullMQ FlowProducer's parent/child semantics, we wait until Phase 6+. As owners, we could prioritize a BullMQ backend if this app's debugging needs justify it — but Phase 1 Drizzle backend covers everything functional. UI is the only gap.

6. **Patterns RFC convergence timeline.** Could be days, could be weeks. Don't block adoption — Events + Jobs are independent of Patterns. The `CrmEntity` Pattern (Phase F) waits.

7. **ADR-023 design space is still wide open.** The 7 questions in Phase C aren't all answered upstream. We resolve them in our spec draft. Some will be opinion calls (YAML triggers vs. in-code) where we make the call grounded in this repo's actual binds.

8. **Two-way contribution flow.** When we hit an issue in upstream and fix it, the upstream PR review cycle is on us. Plan for round-trip latency. The fix landing locally then waiting on upstream merge before others can consume it is standard but adds calendar friction.

---

## What this doc is NOT

- Not a hoisting PR queue. The actual extraction PRs to `@pattern-stack/codegen` are deferred to Phase D.
- Not a complete event taxonomy. Phase A gets the four `crm.sync.*` events. The full taxonomy emerges as consumers materialize.
- Not a commitment to migrate every async surface. Loopback fingerprint store, sync subscription store stay where they are until a clear pain point surfaces.
- Not a `CrmEntity` Pattern spec. That's ADR-14 in this repo + the upstream RFC.

---

## Decision points for you

1. **Adopt Events Phase A immediately, or wait?** Recommend YES — small, isolated, closes B7, no migration cost. Upstream is stable enough; if we hit polish issues we own the fix.
2. **Phase B + Phase C (ADR-023) this week, or push?** Recommend Phase B this week (mechanical), Phase C (bridge ADR + impl) next week. Phase C is the unique IP and benefits from a fresh head.
3. **Hoist `@subsystems/auth` and `@subsystems/sync` upstream now (issues #59 + #60), or wait?** Recommend doing them in parallel with Phase A/B — they're already overdue (open issues since 2026-04-19/20) and the work is mostly extraction-doc. Don't wait for transcripts.
4. **Keep or drop the existing `sync_runs` / `sync_run_items` tables once jobs are migrated?** Decision deferred to Phase D — depends on whether any UI/analytics gets built against them in the meantime.
5. **Atlas project-wide or subsystems-only?** Decide before Phase A. Quick ADR in this repo. If subsystems-only, we maintain two migration paths (codegen-emitted entity tables stay on `drizzle-kit push` / regen). If project-wide, we cut over everything at once.
6. **BullMQ backend prioritization.** Do we want Bull Board badly enough to push BullMQ orchestrator backend to Phase 2 instead of Phase 6? Argument for: CRM sync visibility is worth it. Argument against: distracts from bridge + signals work that's actually new IP.
7. **Bridge consumer-first or upstream-first?** When we author ADR-023, do we (a) ship the implementation in `sales-patterns` first, then extract upstream once it's working (per "build first, extract later" — `feedback_build_first_extract_later.md` memory), or (b) write the spec + scaffold upstream first and consume it here? The pattern from auth + sync extraction was option (a). Recommend same.
