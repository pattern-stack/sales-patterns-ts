# Bridge Migration Map

Phase B deliverable for the Bridge Adoption epic (`pattern-stack/sales-patterns-ts#16`, issue `#18`). Per-event inventory of today's consumers plus the recommended target tier for each event. Gate for Phase C (`#19`).

## How to read this doc

Three tiers, per ADR-023 and the CRM-BRIDGE-ADOPTION handoff:

| Tier | Mechanism | Durability | Use for |
|---|---|---|---|
| 1 | `@OnEvent('X')` in-process | none (at-most-once) | metrics, cache busts, logs |
| 2 | `eventFlow.publishAndStart(event, jobType, input)` | yes (caller tx) | request-path work needing durability + the run id back synchronously |
| 3 | `@JobHandler({ triggers: [...] })` | yes (outbox + ledger) | async fanout, cross-aggregate, independently scalable |

All event metadata (`direction`, `aggregate`, `pool`, `version`) comes from the generated `eventRegistry` at `src/shared/subsystems/events/generated/registry.ts`.

All consumer counts were produced by:

```
bun /Users/dug/Projects/codegen-patterns/src/cli/index.ts events consumers <type>
```

(The npm-shipped `cdp` 0.3.2 binary does not expose the `events consumers` subcommand — same dist gap Phase A hit for bridge install. Running the CLI via the local framework source is the workaround.)

---

## Cross-event summary

| Event type | Direction | Aggregate | Pool | Tier 1 today | Tier 2 today | Tier 3 today | **Target tier** | Rationale |
|---|---|---|---|---|---|---|---|---|
| `crm_sync_started` | change | integration | events_change | 0 | 0 | 0 | **1 (when consumers appear)** | Run-boundary signal. Cheap in-process reactions (metrics, UI toast) — lossy-OK. |
| `crm_sync_completed` | change | integration | events_change | 0 | 0 | 0 | **1 (when consumers appear)** | Run-boundary signal. Same as above. If downstream rollups / dashboards need durability, promote to Tier 3 when that consumer lands. |
| `crm_sync_failed` | change | integration | events_change | 0 | 0 | 0 | **1 + 3 split (when consumers appear)** | Tier 1 for observability (alert / log). Tier 3 later if automated remediation (e.g. re-schedule, break-integration notification) needs durability. |
| `crm_entity_persisted` | change | integration | events_change | 0 | 0 | 0 | **3 (when consumers appear)** | Per-entity fanout — enrichment, LLM extraction, EAV projections, caches. Each is async, cross-aggregate, independently scalable. Classic bridge workload. |

**Today's reality:** there are zero consumers of any kind for any of these events. The producers are in place (all 4 call sites in `sync-crm-entities.use-case.ts`); the *reactions* have not been authored yet. This document therefore records **where future consumers should land** — it is not a list of migrations to perform in Phase C.

Phase C scope narrows accordingly:

1. **No existing-consumer migrations.** Nothing to rewrite from `@OnEvent` → `publishAndStart`/`triggers:`, because nothing is there.
2. **No null-direction remediations.** All producers go through `TypedEventBus`, which stamps `direction` from the generated registry; the bridge fanout will see every one of them.
3. **Phase C becomes:** (a) pick the first real consumer to build, (b) author it at the target tier from this map, (c) optionally add one Tier 1 observability listener to prove the pipe is live. Small PRs per the epic constraint.

See [§Null-direction producers](#null-direction-producers-remediate-in-phase-c) for the audit outcome.

---

## `crm_sync_started`

- **Registry metadata:** `direction: change`, `aggregate: integration`, `pool: events_change`, `version: 1`
- **Producer call site:** `src/modules/crm/use-cases/sync-crm-entities.use-case.ts:123`
- **Tenant stamping:** `{ metadata: { tenantId: input.userId } }` — compatible with `multi_tenant: true`
- **Current Tier 1 subscribers:** none
- **Current Tier 2 callsites (file:line):** none
- **Current Tier 3 triggers:** none
- **Target tier:** **1** (when a consumer lands)
- **Target jobType (if migrating):** n/a — Tier 1 means no job
- **Ordering requirement:** none — run-start is a fire-and-forget signal; no per-aggregate serialization needed
- **Rationale:** Marks the beginning of a sync run. Natural consumers are observability (metrics counter, sync-history UI update, audit log). All are cheap and lossy-OK. If a future consumer genuinely needs durability here (e.g. an operator-visible "sync in progress" status row), revisit and promote to Tier 3.

---

## `crm_sync_completed`

- **Registry metadata:** `direction: change`, `aggregate: integration`, `pool: events_change`, `version: 1`
- **Producer call site:** `src/modules/crm/use-cases/sync-crm-entities.use-case.ts:201`
- **Tenant stamping:** `{ metadata: { tenantId: input.userId } }`
- **Current Tier 1 subscribers:** none
- **Current Tier 2 callsites (file:line):** none
- **Current Tier 3 triggers:** none
- **Target tier:** **1** (when a consumer lands)
- **Target jobType (if migrating):** n/a for Tier 1
- **Ordering requirement:** none — per-run terminal signal; next run's `crm_sync_started` is the natural serializer
- **Rationale:** Run-boundary completion signal. Counts + cursor are already persisted in the sync subsystem's `sync_runs` table (ADR-0003), so downstream readers have a durable source of truth — the event exists for reactive notification, not record-keeping. Metrics + UI. If a future consumer needs to durably fan out per-run (e.g. schedule an incremental enrichment pass over the run's changed rows), promote to Tier 3 at that point with a named jobType — do **not** build it speculatively now.

---

## `crm_sync_failed`

- **Registry metadata:** `direction: change`, `aggregate: integration`, `pool: events_change`, `version: 1`
- **Producer call site:** `src/modules/crm/use-cases/sync-crm-entities.use-case.ts:134`
- **Tenant stamping:** `{ metadata: { tenantId: input.userId } }`
- **Current Tier 1 subscribers:** none
- **Current Tier 2 callsites (file:line):** none
- **Current Tier 3 triggers:** none
- **Target tier:** **1 (observability) + 3 (automated remediation)** — split across two consumer types, when they appear
- **Target jobType (if migrating Tier 3 path):** TBD when consumer lands. Candidates: `mark_integration_broken`, `schedule_sync_retry`, `notify_sync_failure`. Do not pre-declare.
- **Ordering requirement:** Tier 1 none. For Tier 3 remediation jobs, use `concurrency_key: (ctx) => ctx.input.integrationId` so two failures on the same integration don't fan out remediation in parallel.
- **Rationale:** Observability path (Tier 1) is cheap — log, emit metric, page on-call. Automated remediation path (Tier 3) is durable — e.g. flip `integrations.status = 'broken'`, enqueue a retry schedule, send a user-facing notification. These are two different consumers with two different reliability profiles; the event supports both.

---

## `crm_entity_persisted`

- **Registry metadata:** `direction: change`, `aggregate: integration`, `pool: events_change`, `version: 1`
- **Producer call site:** `src/modules/crm/use-cases/sync-crm-entities.use-case.ts:249` (inside a per-record loop — one event per persisted entity)
- **Tenant stamping:** `{ metadata: { tenantId: input.userId } }`
- **Current Tier 1 subscribers:** none
- **Current Tier 2 callsites (file:line):** none
- **Current Tier 3 triggers:** none
- **Target tier:** **3** (when a consumer lands)
- **Target jobType (if migrating):** TBD when consumer lands. Candidates: `enrich_crm_entity`, `extract_facts_from_entity`, `invalidate_entity_caches`, `project_entity_to_dimension_sets`. Each future consumer declares its own jobType + triggers.
- **Ordering requirement:** per-entity — use `concurrency_key: (ctx) => ctx.input.internalId` (or `externalId`) on the user job. Same-entity enrichment runs must not race; unrelated entities can run in parallel. `pool.concurrency = 1` is the wrong knob (blunt; serializes every entity in the tenant).
- **Rationale:** Canonical fan-out workload. Fires many times per run (once per persisted record). Downstream reactions (LLM extraction, EAV dimension-set projection, cache busts, search indexing) are independently scalable and benefit from durability — skipping a record because an in-process subscriber crashed mid-run would be a data integrity bug. This is what the bridge is for.

---

## Null-direction producers (remediate in Phase C)

**None found.** Every publish call in the codebase routes through `TypedEventBus.publish()`, which stamps `metadata.direction` from the generated `eventRegistry`. No producer bypasses the typed bus into raw `IEventBus.publish()`.

Verification methodology:

1. `grep -rn "events\.publish\|eventBus\.publish\|publishAndStart\|publishMany" src --include='*.ts'` excluding `node_modules`, `/generated/`, `.spec.ts`, `.test.ts`, `/shared/subsystems/bridge/`, `/shared/subsystems/events/`, `/shared/base-classes/` — matches only the 4 `this.events?.publish(...)` calls in `sync-crm-entities.use-case.ts` plus two comments in the jobs subsystem referencing `EventFlowService.publishAndStart`.
2. `grep -rn "this\.events\b\|TypedEventBus\|TYPED_EVENT_BUS" src --include='*.ts'` outside the subsystem tree — only the `CrmModule` DI wiring and the use case above, all typed.
3. `lifecycle-events.ts` in `src/shared/base-classes/` calls raw `eventBus.publish`/`publishMany` — that's the synced-entity family base class's internal lifecycle plumbing, not an app-level event, and it predates the `TypedEventBus` facade. It emits framework lifecycle events (`entity.created` / `entity.updated` / `entity.deleted`) that are *not* part of the app's `eventRegistry`. Those events will be null-direction from the bridge's perspective if the lifecycle code is ever wired to the outbox — **this is a latent risk, not an active one**, because today none of the CRM entity modules opt in to lifecycle-event publication. Flag for Phase C as a "verify before any entity opts into `emits:`" item. No action needed until then.

No remediation work required before Phase C.

---

## What Phase C should actually do

Given the absence of existing consumers, the narrow scope for Phase C is:

1. **Pick the first real reaction to build.** Most likely candidate: a `crm_entity_persisted` Tier 3 consumer that does something concrete (cache invalidation is cheapest; LLM/enrichment is more valuable but heavier).
2. **Author it at the target tier from this map.** One PR, one event, one job — per the epic's "small PRs" constraint.
3. **Optionally add one Tier 1 listener** (e.g. a `MetricsListener.onCompleted @OnEvent('crm_sync_completed')`) to prove the in-process path is live.
4. **Do not speculatively build remediation / enrichment consumers.** If there's no named downstream need, the event is already durably in the outbox and bridge fanout will pick up a trigger the day one is added. No loss.

Phase C's PR template should reference this map's target-tier recommendation for whatever event it touches, and update this doc's Tier-today column when it lands.

---

## References

- Epic: `pattern-stack/sales-patterns-ts#16`
- This issue: `pattern-stack/sales-patterns-ts#18`
- Phase A PR (install + tenant retrofit): `pattern-stack/sales-patterns-ts#22` (merged at `b3d66fe`)
- Handoff: `/Users/dug/Projects/codegen-patterns/docs/handoffs/CRM-BRIDGE-ADOPTION.md`
- Consumer guide: `/Users/dug/Projects/codegen-patterns/docs/CONSUMER-SETUP.md` §Bridge subsystem
- ADR-023 (Event-to-Job Bridge): `/Users/dug/Projects/codegen-patterns/docs/adrs/ADR-023-event-to-job-bridge.md`
- Generated registry: `src/shared/subsystems/events/generated/registry.ts`
