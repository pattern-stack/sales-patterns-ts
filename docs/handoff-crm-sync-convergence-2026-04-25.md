# Handoff — CRM Sync convergence on upstream subsystem (#50)

**Session date:** 2026-04-25
**Branch:** `feat/crm-sync-converge-on-subsystem`
**Spec:** `specs/2026-04-25-converge-crm-sync-on-subsystem.md`
**GitHub issue:** [#50](https://github.com/pattern-stack/sales-patterns-ts/issues/50)
**Sibling demo:** [#53](https://github.com/pattern-stack/sales-patterns-ts/issues/53) on `feat/transcript-adapter-demo` (validates pattern reuse for non-CRM)

This is the single-entry-point summary for resuming the work from a fresh
`/orchestrate` session.

---

## What's done — live-proven on the seed HubSpot portal

| AC | Description | Status | Evidence |
|---|---|---|---|
| **AC#1** | No-op sync emits ONLY `crm_sync_started` + `crm_sync_completed` | ✅ proven | `gh issue view 50` — comment with jq output |
| **AC#3** | `sync_runs` populated with `status='no_changes'` per entity type | ✅ proven | 3 rows per sync, all `no_changes` |
| **AC#4** | `sync_run_items` with `operation='noop'` for fetched records | ✅ proven | 1 row per HubSpot GTE-watermark record, all `noop` |
| **Idempotency** | Back-to-back syncs identical event signature | ✅ proven | sync 1 + sync 2 both emit only the cardinal pair |

**The convergence achieves its goal:** from 80 events on a no-op sync (legacy path)
down to **2 events** (cardinal `started + completed`). `sync_runs` /
`sync_run_items` now have authoritative audit rows. Cursors persist via
`PostgresCursorStore`, eliminating `StubSyncSubscriptionStore` (resolved per spec
AC#8).

---

## What's left

### Phase 2b — remaining acceptance criteria (~5 minutes)

- **AC#2** — cursor survives worker restart. `pkill -f 'bun worker.ts'`,
  re-run sync, expect ≤2 events. Cursor row in `sync_subscriptions` should
  be unchanged across the restart.
- **AC#5** — real-change cascade. Touch a HubSpot deal name in the UI; sync
  should emit:
  - 1× `crm_sync_started`
  - 1× `crm_entity_persisted` (correlated by `metadata.rootRunId`)
  - 1× `opportunity.updated` (BaseService lifecycle)
  - ≥1× `opportunity.field_changed`
  - 1× `crm_sync_completed`
  - PLUS one `sync_run_items` row with `operation='updated'` and
    `changed_fields={"name": {"from": "...", "to": "..."}}`

### Phase 3 — dead-code cleanup

Delete the legacy code that the convergence supersedes (per spec
"Goal state → What gets deleted"):

- `src/modules/crm/use-cases/sync-crm-entities.use-case.ts` (~600 LOC, hand-rolled orchestrator) — **but only after SFDC change sources land**, since SFDC dispatches here. Either land SFDC change sources first, or scope this PR HubSpot-only and delete in a follow-up
- `src/modules/crm/use-cases/sync-crm-entities.contracts.ts` (port interfaces)
- `src/modules/crm/use-cases/persistence-diff.ts` (replaced by `DeepEqualDiffer`)
- `src/modules/crm/wiring/entity-sync-ports.ts` (port factories)
- `src/modules/crm/sync/sinks/{account,contact,opportunity}-sync.sink.ts` (3 dead-code siblings to the new `*.sink.ts` files)
- `src/modules/crm/use-cases/__tests__/{sync-crm-entities.use-case.test.ts, sync-crm-entities.e2e.test.ts, loopback-integration.test.ts}` (replaced by tests against the new orchestrator)
- `src/modules/crm/subscriptions/sync-subscription.store.ts` (StubSyncSubscriptionStore impl)

### Open the PR

When AC#2 + AC#5 are captured and Phase 3 cleanup is in (or scope-cut to a
follow-up), `gh pr create --base main --head feat/crm-sync-converge-on-subsystem`.
Include the captured evidence (jq outputs + SQL outputs) in the PR description
per spec's "Required PR-description evidence checklist."

---

## Branch state

```
feat/crm-sync-converge-on-subsystem  (HEAD)
├── f0d033e  chore(crm/sync): set scope on crm.sync.poll job runs
├── 0186929  fix(crm/hubspot): drop adapter-internal unstable fields at mapper layer
├── 268c26f  fix(crm/sync): extend eavValueEquals to handle bool↔string and float-precision
├── 50b0c33  fix(crm/sync): drop bogus sql-target from seeder onConflictDoNothing
├── bc099d3  chore(pts): align patterns.yaml backend port with .env (9100)
├── 35673c9  fix(crm/sync): import CrmSyncModule in worker.ts so crm.sync.poll registers
├── 48a7e07  feat(crm/sync): wire CrmSyncOrchestrator into prod path for hubspot-crm
├── ed9b070  fix(crm/sync): defensive guard on null localId in orchestrator emission
├── e924d88  feat(crm/sync): add CrmSyncOrchestrator
├── 1b3cda7  feat(crm/sync): add HubSpot poll change sources with loopback pre-filter
├── 5adb657  feat(crm/sync): extract CrmAssociationPostPass
├── 99faa0f  feat(crm/sync): add CrmSubscriptionSeeder with INSERT ON CONFLICT
├── fa4303c  feat(crm/sync): add OpportunitySink/AccountSink/ContactSink
├── 53baa0d  feat(crm/sync): add CrmFieldDiffer wrapping DeepEqualDiffer
├── 421388b  chore(sync): apply sync_subscriptions FKs + indexes
├── 2e3226d  refactor(sync): move SyncRunRecorderService into subsystems/sync/runtime
├── 6988338  chore(crm): suppress audit-table lifecycle emission
├── a0d3a65  spec(crm): R2 design-loop amendments
└── b222e1b  spec(crm): R1 design-loop amendments
```

Quality gates: `bun x tsc --noEmit` clean, `bun test src` 376+ pass / 11 skip /
82 frontend baseline fail (unchanged).

---

## SFDC parity — confirmed unchanged

`crm-sync.factory.ts:162` dispatches `hubspot-crm` → `CrmSyncOrchestrator`,
everything else → legacy `SyncCrmEntitiesUseCase`. SFDC code path is the
legacy use case which we have NOT touched. SFDC sinks would need a future
PR (HS-style change sources for SFDC + remove the orchestrator's
`provider !== 'hubspot-crm'` guard).

---

## Architectural lessons captured for future work

1. **Adapter-level vs differ-level concerns** — provider-internal unstable
   fields (`hs_time_in_*`, etc.) live at the adapter mapper, not in the
   differ. SFDC's `pickFields(record, exclude=['attributes'])` was the
   precedent; HubSpot now has the analogous `pickStableFields(props)` per
   `0186929`. **Build-first-extract-later**: when a third provider needs
   the same shape, lift to a typed `unstableFields()` hook on a base
   mapper. Until then, per-provider literal lists.

2. **Boolean/string + float-precision tolerance in EAV comparator** —
   `eavValueEquals` extended in `268c26f` to absorb HubSpot's
   stringified flags (`"true"`/`"false"`) and extended-decimal precision
   (`"53999.99999..."` ≡ `54000`). Value-coercion semantics, not
   provider-specific.

3. **Drizzle `onConflictDoNothing({target: sql\`...\`})` doesn't work** —
   the `as never` cast bypasses the type check but the runtime calls
   `escapeName(column.name)` and crashes on raw `SQL`. Use targetless
   `onConflictDoNothing()` — Postgres swallows conflicts from any unique
   constraint. Documented in `crm-subscription-seeder.ts`.

4. **Module DI cycle resolution** — `CrmSyncFactory` injects
   `CrmSyncOrchestrator`, whose deps live in `CrmSyncModule`. To break
   the cycle, `CrmSyncFactory` + `CrmSyncJob` were moved from
   `CrmModule` to `CrmSyncModule`. `worker.ts` had to import
   `CrmSyncModule` alongside `CrmModule` — initial omission caused
   `BootValidationError: missingHandlers: ['crm.sync.poll']`.

5. **Job-run scope convention** — `IJobOrchestrator.start({ scope:
   { entityType, entityId } })` populates `job_run.scope_entity_*`
   columns the observability viewer uses for grouping. CRM trigger
   sets `entityType: 'integration', entityId: integration.id`. Future
   handlers should follow. Tracked in [#54](https://github.com/pattern-stack/sales-patterns-ts/issues/54).

---

## Sibling demo (#53) — Transcript adapter

Branch `feat/transcript-adapter-demo` (off `0186929`). 1 commit, 55 new
tests, tsc clean.

Demonstrates the convergence pattern reuses cleanly for a non-CRM domain
(Transcript with Fathom-mock provider). Ground-truth shape mirrors
dealbrain v1's transcript entity + Tempo-Systems/dealbrain#1504's Fathom
adapter.

**Pending user evaluation** — user noted transcripts likely won't be EAV
entities; the agent's current scaffold uses EAV, would simplify if the
user confirms (sink drops the FieldValueService composition, EAV cast
goes away).

PR will target the convergence branch initially; rebase to main once #50
merges.

---

## Related issues

- **#50** — this work
- **#53** — Transcript adapter demo (sibling validation)
- **#54** — Observability jobs DTO follow-ups (surface input/output, codify scope across handlers)
- **#46** — Integration auth architecture learnings (PR #1504) — long-lived reference
- **#31** — Sync engine contracts upstream improvements — long-lived reference
- **#27** — Bridge_delivery retention upstream tracker

---

## Resuming from this handoff

```bash
cd /Users/dug/Downloads/dealbrain-v2
git checkout feat/crm-sync-converge-on-subsystem
git log --oneline -3                     # verify HEAD = f0d033e or later
bun x tsc --noEmit                       # should be clean
bun test src                             # should be 376+ pass

# Start dev environment
pts dev                                  # backend :9100, frontend :4000

# Drive AC#2 (worker restart cursor survival)
psql "$DATABASE_URL" -c "SELECT id, domain, cursor FROM sync_subscriptions WHERE adapter='crm-sync';" | tee /tmp/cursors-pre.log
pkill -f 'bun worker.ts'                 # kill workers; pts dev respawns
sleep 5
psql "$DATABASE_URL" -c "..." | tee /tmp/cursors-post.log
diff /tmp/cursors-pre.log /tmp/cursors-post.log  # MUST be empty
T=$(date -u +%Y-%m-%dT%H:%M:%SZ)
curl -fsS -X POST http://localhost:9100/crm/integrations/76968350-56a8-4d61-9579-80e712031cb0/sync
sleep 8
curl -s "http://localhost:9100/api/observability/events?since=$T&limit=500" | jq '.items | group_by(.type) | map({type:.[0].type, count:length})'
# expect only crm_sync_started + crm_sync_completed (AC#2 ✅)

# Drive AC#5 (real-change cascade)
# 1. Open HubSpot deal in browser, rename it (e.g., add "[touched]" suffix)
# 2. Trigger sync
# 3. Capture rootRunId from crm_sync_started, query the cascade
T=$(date -u +%Y-%m-%dT%H:%M:%SZ)
curl -fsS -X POST http://localhost:9100/crm/integrations/76968350-56a8-4d61-9579-80e712031cb0/sync
# wait, then:
curl -s "http://localhost:9100/api/observability/events?since=$T&limit=500" | jq '.items[] | {type, payload}'
psql "$DATABASE_URL" -c "SELECT entity_type, operation, changed_fields FROM sync_run_items WHERE operation='updated' ORDER BY created_at DESC LIMIT 1;"
```

After AC#2 + AC#5: decide on Phase 3 cleanup scope (HubSpot-only delete now,
or wait for SFDC change sources). Then open PR.
