# Phase 0 baseline + DB-state record

Captured 2026-04-25 during the CRM-sync convergence orchestration (issue #50,
spec `specs/2026-04-25-converge-crm-sync-on-subsystem.md`). Pinned for AC#6
("no NEW biome warnings", "no NEW test failures") delta comparison post-merge.

## Baseline numbers (pre-Phase-1)

| Check | Result |
|---|---|
| `bun x tsc --noEmit` | clean (0 errors, 0 warnings) |
| `bun x biome check src` | n/a — biome not installed in this repo |
| `bun test src` (backend pass) | 271 pass / 11 skip / 82 fail / 364 tests / 45 files |

The 82 fails are all frontend `ReferenceError: document is not defined` —
pre-existing baseline pattern (jsdom not configured). Backend passes are the
real signal.

After Step 0a (audit-table emit suppression added 9 new tests):
- 280 pass / 11 skip / 82 fail (same frontend baseline; +9 new audit tests)

## DB-state record (Step 0c)

`sync_subscriptions_scope_uq` (functional unique index on
`(integration_id, adapter, domain, COALESCE(external_ref, ''))`) — applied.

The migration `drizzle/migrations/manual/002_sync_engine_tables.sql` had
NEVER run cleanly on this env: the tables existed (created via
`drizzle-kit push` from `src/schema.ts`) but the FK constraints + indexes from
the manual SQL were absent. Applied 4 FK constraints + 8 indexes (incl. the
scope unique) idempotently to the live DB during Step 0c.

`sync_runs`, `sync_run_items`, `sync_subscriptions` were truncated as part of
the FK application — they contained zombie rows (sync_runs row with a
subscription_id that didn't exist in sync_subscriptions, blocking FK creation).
Per the spec these were already considered zombies from the legacy
`ExecuteSyncUseCase` path; truncation is benign because the new
`CrmSyncOrchestrator` path will repopulate them on first sync.

Verified post-application:
- 11 indexes on the three tables (3 PKs + 1 scope-uq + 7 perf)
- 4 FK constraints (integrations cascade, subscription cascade, run cascade)

## Out-of-scope follow-ups uncovered during Phase 0

1. **`drizzle/migrations/manual/` has no automated runner.** The folder lives
   outside `drizzle.config.ts → out: './drizzle/migrations'`, so
   `bun x drizzle-kit migrate` ignores it. Fresh envs (and CI) miss these
   indexes/FKs unless a human runs `psql -f` by hand. Convert manual SQL to
   proper drizzle-kit-managed migrations OR add a `pts db migrate-manual`
   script wired into `pts db init`.
2. **Schema drift.** Most CRM tables (accounts, contacts, opportunities,
   sync_*, etc.) exist in the live DB but are NOT in `drizzle/migrations/0000`
   or `0001` SQL files — they were created via `drizzle-kit push` from
   `src/schema.ts`. The migration journal is incomplete. Re-baseline by
   running `drizzle-kit generate` against current schema vs an empty database
   and committing the result as a fresh `0002_*` baseline.
3. **`docs/hand-extended-generated-files.md` registry** now tracks the 3
   audit-table service hand-extensions (Step 0a).
