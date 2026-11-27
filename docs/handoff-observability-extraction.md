# Handoff — Observability layer (sales-patterns + codegen-patterns)

**Goal:** Build a runtime observability surface for the live stack (pool depths, sync-run health, failed jobs, bridge delivery state). Prototype in sales-patterns to unblock immediate debugging. Extract upstream into `codegen-patterns` once a second concrete consumer exists.

This work spans **two repos**:

```
<this repo>/                                (primary — consumer + prototype)
/Users/dug/Projects/codegen-patterns/       (upstream — eventual home)
```

---

## Why we're doing this

Two concerns surfaced in the previous session (both still live):

1. **No way to test against the running stack.** Existing smoke scripts (`scripts/hubspot-smoke.ts` etc.) bootstrap their own AppModule and bypass the live workers + bridge entirely. They prove code paths work; they don't prove the deployed topology works.

2. **Zero on-demand visibility into the live stack.** A single `BridgeMetricsReporter` sampler exists (logs every 60s); nothing else. No way to query "what's happening RIGHT NOW" — pool depths, recent sync_runs, last cursors, failed jobs. Debugging the live stack means tailing logs and writing ad-hoc SQL.

The downstream blocker — the CRM_PORT_REGISTRY → factory → use-case dispatch gap (see "Active gaps" below) — needs visibility tooling to debug the first time we run a real sync against the live stack.

---

## Sequencing — prototype, then extract

Per the user's validated **build-first-extract-later** principle (Gate-1 auth, HubSpot adapter findings):

```
Stage 1 — Prototype in sales-patterns     ← start here
  Extend the existing src/shared/observability/ module with on-demand
  status surface. Get debugging tooling we can use today.

Stage 2 — Use it (drives Stage 3 below)
  Build the CRM trigger endpoint + factory (separate scope, see
  "Active gaps") and run a live sync. Stage 1's surface is what
  makes that observable.

Stage 3 — Extract upstream
  After Stage 2: we have TWO concrete consumers of "app code reading
  upstream subsystem state" — BridgeMetricsReporter (existing) and
  StackStatusService (new). That's the extraction trigger.
  
  File upstream issue for an `observability` subsystem in
  codegen-patterns. Both app-side pieces become consumers of
  upstream primitives. Cleans up the long-standing bridge-metrics
  wart at the same time.
```

**Don't skip Stage 1 to extract first.** Speed-to-use matters here; the upstream PR + version bump cycle would block the live-sync debugging we want today.

---

## Stage 1 plan — sales-patterns

```
src/shared/observability/                  (extend in place — module exists)
├── observability.module.ts                (edit — register controller + service)
├── bridge-metrics.reporter.ts             (existing — untouched)
├── stack-status.service.ts                (new — SQL sampling helpers)
└── stack-status.controller.ts             (new — GET /dev/status)
```

**Endpoint shape:**

```
GET /dev/status → JSON snapshot:
{
  pools: [
    { name: 'crm_sync', pending: 0, running: 0, claimed_age_p95_ms: null }
    /* … */
  ],
  sync_runs: { last_5_per_integration: [...] },
  bridge:    { last_24h_status_histogram: {...}, last_5_failures: [...] },
  jobs:      { last_5_failed: [...] },
  cursors:   [{ integrationId, entity, lastCursor, lastSyncAt }]
}
```

**Constraints:**
- Pure SQL via `DRIZZLE` injection. No new tables. No new infra.
- Dev-only — gate behind `NODE_ENV !== 'production'` or a feature flag.
- Hand-written (not codegen). `ObservabilityModule`'s docstring already invites exactly this kind of addition.

**Effort:** ~25 min.

**Verification:** `curl localhost:9002/dev/status | jq`

---

## Stage 3 plan — codegen-patterns extraction

Trigger this AFTER Stage 1 and at least one debugging use through it.

**File upstream issue:** "Add `observability` subsystem — runtime status queries against subsystem state (jobs, bridge, sync, events)."

```
codegen-patterns proposed shape:

  runtime/subsystems/observability/
  ├── observability.protocol.ts          (IObservabilityService interface)
  ├── observability.drizzle-backend.ts   (queries each subsystem's tables)
  ├── observability.module.ts            (Module → Backend → Factory)
  └── reporters/
      ├── bridge-metrics.reporter.ts     (relocated from this app)
      └── (room to grow)
```

**Cited drivers in the upstream issue:**
- BridgeMetricsReporter (already app-side; should have been upstream from the start)
- StackStatusService (Stage 1)
- The "every consumer of jobs/bridge/sync needs visibility into them" generic need

**Then back in this app:** delete `src/shared/observability/`, swap to `import { ObservabilitySubsystemModule } from '@pattern-stack/codegen/runtime/observability'`. Net negative LOC in this app.

---

## State of the live stack (at handoff time)

```
Running processes (PID files in /tmp):
├── backend          PID in /tmp/db-backend.pid       :9002 (PORT env)
├── worker-events    PID in /tmp/db-worker-events.pid POOLS=events_*
└── worker-user      PID in /tmp/db-worker-user.pid   POOLS=crm_sync,...

Docker (pts services):
├── postgres   :6432
└── redis      :7379

DB state (queryable now):
├── 1 integration: hubspot-crm portal 343182496
├── 44 opportunities / 20 accounts / 46 contacts (from prior syncs)
├── 18 sync_runs (latest 2026-04-21, none since worker restart)
├── 8 domain_events (all old)
├── 0 bridge_delivery rows (worker handler path never exercised)
└── 1 job / 0 job_run rows
```

**Notes:**
- `pts dev` may not be running — check with `pgrep -fl "bun (src/main.ts|worker.ts)"`. If not, restart per CLAUDE.md "split-worker topology" section. Use `PORT=9002` because Docker holds 9000.
- `pts dev` itself launches workers automatically since `pattern-stack/pattern-stack@bc0a6ed` (also the previous session's work — landed on main).
- Frontend is intentionally disabled in `patterns.yaml` (no `frontend/package.json` exists).

---

## Critical context (don't relearn this)

### Recent framework fixes shipped this week

```
codegen-patterns@main (post-v0.4.2; not yet released):
├── e7348cd  fix(jobs): instantiate handlers via ModuleRef so @Inject
│            params resolve  ← prerequisite for ANY @JobHandler with deps
└── c685a63  fix(jobs): same for memory backend (twin)

sales-patterns mirrors both fixes locally in src/shared/subsystems/jobs/.
When upstream releases the next version, this app can drop the local
mirror.
```

### Stack H is SHIPPED, not paused (corrects prior memory)

Phase 1 of App-Defined Patterns landed 2026-04-21 — ADR-031, PRs #142–#145.
`docs/adrs/ADR-031-app-defined-patterns.md` in codegen-patterns is the binding
design doc. This app's entity YAML already uses `pattern: Synced`.

### What this app has NOT adopted from Phase 1

Nothing missing for adoption — the YAML migration is done. There is no
`CrmEntityRepository` base class to wrap (EAV dual-write lives in use cases
per ADR-13 revised, which is outside Pattern scope per ADR-031 Decision 3).

---

## Active gaps (in priority order)

```
1. CRM_PORT_REGISTRY dispatch bug          ← blocker for live sync
   src/modules/crm/crm.module.ts:346 (and :394, :419) wires
   `SyncCrmEntitiesUseCase` with `adapter: sfdc` HARDCODED. The
   provider field on its input is just a row-label; actual API
   calls go through the fixed adapter. So a HubSpot trigger
   would hit Salesforce APIs.
   
   Fix shape: CrmSyncFactory (~50 lines) that loads the integration,
   picks adapter from CRM_PORT_REGISTRY, builds a configured
   use case per call. Out of patterns scope (cross-cutting
   orchestration, not domain trio).

2. No @JobHandler exists for any CRM flow
   Worker pool `crm_sync` is registered but has nothing to claim.
   Once the dispatch bug is fixed, wrap the use case in a
   @JobHandler('crm.sync.poll', { pool: 'crm_sync' }) so triggers
   become async. ~25 lines.

3. No HTTP trigger endpoint
   POST /crm/integrations/{id}/sync doesn't exist. Need a thin
   controller + use case (~50 lines) that enqueues the job.
   Auth pattern: copy from sibling OAuth controllers (no guards
   today — it's a greenfield TODO).

4. Smoke scripts bypass running stack
   scripts/hubspot-smoke.ts etc. bootstrap their own AppModule.
   Not a bug per se, but limits debugging value. Either rewrite
   to HTTP-trigger the live backend (after #3 lands) or document
   they're code-path tests, not topology tests.
```

These are NOT blockers for Stage 1 of the observability work. They're what Stage 1 makes debuggable.

---

## Reference docs

```
codegen-patterns:
├── docs/adrs/ADR-031-app-defined-patterns.md       (Patterns binding spec)
├── docs/RFC-app-defined-patterns.md                (narrative)
├── docs/specs/app-defined-patterns-implementation.md
├── docs/CONSUMER-SETUP.md                          (Patterns adoption recipe)
└── docs/RUNBOOK-bridge.md                          (bridge sampler interpretation)

sales-patterns:
├── CLAUDE.md                                        (project overview)
├── docs/hand-extended-generated-files.md           (regen survival rules)
├── docs/post-crm-sync-followups.md                 (deferred work list)
├── specs/2026-04-16-crm-sync-engine-overhaul.md    (CRM sync spec)
└── docs/handoff-observability-extraction.md        (this doc)
```

---

## Suggested first 5 minutes of the new session

```
1. Verify the stack is up:
   pgrep -fl "bun (src/main.ts|worker.ts)"
   curl -sI http://localhost:9002/docs   # 200 OK?

2. Re-read this handoff fully (you're holding it now).

3. Skim ADR-031 if planning extraction work in this session.

4. Check current DB state:
   PGPASSWORD=password psql -h localhost -p 6432 \
     -U sales-patterns -d sales-patterns \
     -c "SELECT pool, status, count(*) FROM job_run \
         GROUP BY pool, status;"
   # Establishes "what counts existed when I started"

5. Begin Stage 1 in src/shared/observability/.
```

---

## Conventions to honor

- **Tree-style paths in chat** (per saved memory feedback). When listing ≥3 paths use `├── └──` glyphs, not flat lists.
- **Verify before asserting from memory.** Memory is point-in-time; many things have moved. Read code/docs before claiming a state.
- **Don't skip-hooks, don't force-push, don't amend** without explicit user direction.
- **CrmModule mandatory service-layer (ADR-9)** — anything we add follows the controller → use case → service → repo flow.
- **EAV dual-write lives in use cases (ADR-13 revised)** — services don't write across domains.
