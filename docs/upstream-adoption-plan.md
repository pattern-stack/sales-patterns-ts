# Upstream Adoption Plan — Hoisting + Events/Jobs Integration

**Date:** 2026-04-21
**Status:** Planning — not yet executing
**Owner:** Doug + Claude
**Related:** `docs/post-crm-sync-followups.md`, `docs/stack-3-hubspot-adapter-findings.md`, `docs/stack-4-outbound-findings.md`, upstream `@pattern-stack/codegen` ADR-008 / ADR-022 / ADR-031

---

## TL;DR

1. **CRM is more centralized than it looks.** The `ICrmPort` + canonical models + entity graph are 100% domain-centralized; provider adapters are thin. ~22% of CRM-adjacent code already lives in provider-agnostic subsystems (`src/subsystems/{auth,sync}/`).
2. **Hoisting to upstream `@pattern-stack/codegen` is gated on the Patterns RFC** (in flight on `feat/patterns-primitive` branch, ADR-031). Until that lands, we keep the subsystem extracts in-repo as `src/subsystems/`.
3. **Events + Jobs Phase 1 is shipped upstream** (15 PRs merged 2026-04-20). We can adopt both NOW via `pts codegen subsystem install`. Doing so unlocks (a) the deferred B7 event-emission work, (b) replacing our hand-rolled sync orchestration with a real job orchestrator, (c) clearing the path for transcripts/Gong/etc. by giving every workstream a uniform job substrate.
4. **Recommended sequence:** Events (1 day) → Jobs (3-5 days) → migrate sync orchestration to jobs (1 week) → revisit hoisting once Patterns lands.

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

The `sync_runs` / `sync_run_items` schema overlaps heavily with `job_run` / `job_step`. ADR-022 explicitly cites Dealbrain-style "no hierarchy / no ownership" as the motivating pain point. We're literally the case study.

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

## Part 5 — Recommended Sequence

### Phase A — Adopt Events (1 day)

**Goal:** close the B7 deferred event-emission work; surface `crm.sync.*` events to any future consumer (UI status bar, analytics, LLM context refresh).

1. Run `pts codegen subsystem install events` (per EVT-8 scaffold). Lands in `src/subsystems/events/` matching our existing layout.
2. Atlas migration: add `domain_events` table.
3. Wire `EventsModule.forRoot({ backend: 'drizzle' })` in `app.module.ts`.
4. Declare first events in `events/*.yaml`:
   - `crm_sync_started.yaml`, `crm_sync_completed.yaml`, `crm_sync_failed.yaml`, `crm_entity_persisted.yaml`
5. `pts codegen gen-all` to emit typed `TypedEventBus` facade.
6. Update `SyncCrmEntitiesUseCase` to inject `TYPED_EVENT_BUS` + emit at the four sites.
7. One smoke: trigger sync, query `domain_events` table, assert events present.

**No consumers needed** — outbox-pattern persistence is the value. Subscribers wire up later.

### Phase B — Adopt Jobs subsystem (3-5 days)

**Goal:** install the orchestration layer without yet migrating existing flows. Foundation for Phase C.

1. Run `pts codegen subsystem install jobs` (per JOB-6 scaffold). Lands in `src/subsystems/jobs/`.
2. Atlas migration: add `job`, `job_run`, `job_step` tables.
3. Wire `JobsDomainModule.forRoot({ multiTenant: true })` (we want tenant scoping — `userId` is our tenant) + `JobWorkerModule.forRoot({ pools: ['crm_sync', 'crm_outbound'] })`.
4. Verify worker boots, claims-loop runs, no jobs land yet.
5. Add a smoke `@JobHandler` (e.g., `EchoJob`) to prove enqueue → worker claim → completion → step recording.

**Don't migrate anything yet.** Just stand up the substrate.

### Phase C — Migrate `SyncCrmEntitiesUseCase` to a job (1 week)

**Goal:** the highest-value migration. Sync becomes scheduled, replayable, scoped, observable.

1. Convert `SyncCrmEntitiesUseCase` to `SyncCrmEntitiesJobHandler extends JobHandlerBase<SyncInput>`.
2. Each entity domain becomes `ctx.step('sync_account', () => ...)` — memoized, replayable.
3. Replace `SyncRunRecorderService` callers with `IJobRunService.listForScope({ scope: { entityType: 'integration', entityId } })`.
4. Schedule per-integration cron via `IJobOrchestrator.schedule()`.
5. Deprecate `sync_runs` + `sync_run_items` tables (data migration if any consumers, otherwise drop).
6. Outbound: `WriteCrmFieldUseCase` becomes `WriteCrmFieldJobHandler` triggered from the `events_outbound` pool subscriber.

This is the meat of the integration. After Phase C, CRM sync looks like every other workstream we'll add (transcripts, calendar, files).

### Phase D — Hoist when Patterns lands (deferred)

Watch `feat/patterns-primitive` branch + ADR-031. When merged:

1. Re-evaluate hoisting `@pattern-stack/auth` and `@pattern-stack/sync` as proper packages (they don't strictly need Patterns, but the package conventions will mature alongside the RFC).
2. Define `CrmEntity` Pattern in `src/patterns/` (per ADR-14 in this repo's spec).
3. Migrate `OpportunityRepository`-style hand-written base classes to `Pattern.compose()` form.
4. PR upstream consumer demo for the `CrmEntity` Pattern.

---

## Part 6 — Risks + Open Questions

1. **Phase 1 maturity.** Upstream Events + Jobs Phase 1 just landed. There are open polish PRs (F4, F11, F9+F10) and a TEST-SESSION-1 retrospective in flight. Adopting now means living on the edge — we may hit issues that get fixed in upstream patches and need to re-run `subsystem install` to pull updates. Recommend pinning to a specific commit and bumping deliberately.

2. **`subsystem install` workflow not yet exercised here.** EVT-8 / JOB-6 scaffold templates exist but we haven't run them. First adoption may surface integration friction with our `pts codegen` engine setup (`patterns.yaml: codegen.engine: ../../Projects/codegen-patterns`).

3. **Schema migration tooling shift.** Upstream now requires Atlas, not `drizzle-kit push`. We currently use neither (codegen output ships Drizzle definitions; we sync schema by re-running codegen). Adopting subsystems means committing to Atlas for at least the subsystem schemas — will set precedent for the whole project.

4. **`SyncRunRecorderService` deprecation.** It writes to CRM-specific tables and any UI/analytics consumers would need updating. No known consumers today (sync run data only consumed by the recorder itself + the smoke output), but worth checking.

5. **BullMQ deferral.** Upstream Phase 1 Jobs is Drizzle-backend-only. If we ever want Bull Board's UI or BullMQ Flow Producer's parent/child semantics, we wait until Phase 6+. Given Bull Board would actually be useful for debugging CRM sync, this might motivate keeping the existing `pollStrategies` for a while OR contributing the BullMQ backend upstream.

6. **Patterns RFC convergence timeline.** Could be days, could be weeks. Don't block our adoption work on it — Events + Jobs are independent.

---

## What this doc is NOT

- Not a hoisting PR queue. The actual extraction PRs to `@pattern-stack/codegen` are deferred to Phase D.
- Not a complete event taxonomy. Phase A gets the four `crm.sync.*` events. The full taxonomy emerges as consumers materialize.
- Not a commitment to migrate every async surface. Loopback fingerprint store, sync subscription store stay where they are until a clear pain point surfaces.
- Not a `CrmEntity` Pattern spec. That's ADR-14 in this repo + the upstream RFC.

---

## Decision points for you

1. **Adopt Events Phase A immediately, or wait?** Recommend YES — small, isolated, closes B7, no migration cost. Upstream is stable enough.
2. **Phase B + C this week, or push to next week?** Recommend stretching to next week — Phase A first, validate the install pattern, then go big.
3. **Hoist `@subsystems/auth` and `@subsystems/sync` upstream now (no Patterns) or wait?** Recommend wait — adds packaging overhead with only 2 consumers each. Transcripts work would justify it.
4. **Keep or drop the existing `sync_runs` / `sync_run_items` tables once jobs are migrated?** Decision deferred to Phase C — depends on whether any UI/analytics gets built against them in the meantime.
