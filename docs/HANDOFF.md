# Handoff — Dealbrain v2 + Codegen-Patterns Upstream Fixes

**Written:** 2026-04-18
**State:** Working build, ready to continue from any machine with the repo layout below.

---

## Repo layout assumed

```
<sandbox-root>/
├── dealbrain-v2/                          # This repo
├── codegen-patterns/                       # Main checkout, commit a33b8c2
├── codegen-patterns-upstream-fixes/        # Worktree, 6 unpushed fix branches
└── agentic-patterns-ts/                    # Not touched this session
```

On macOS in this session that's `/Users/dug/Projects/sandbox/...`. On another machine, mirror the sibling layout — `dealbrain-v2` and `codegen-patterns` **must** be siblings because `src/shared/base-classes/*` re-exports via `'../../../../codegen-patterns/runtime/...'`. (Once upstream PR #6 lands and you regen, the vendoring replaces those relative imports with inline copies and the sibling layout stops mattering.)

---

## Dealbrain-v2 state

### Committed on `main`

Single feature commit scaffolds the full CRM domain:
- 5 entities: `account`, `contact`, `opportunity`, `field_definition`, `field_value`
- 1 junction: `opportunity_contact` (role enum, temporal, sourced)
- All 12 generated files per module (entity, repo, service, controller, module, DTOs x3, index, use-cases x3)
- Drizzle schema root at `src/schema.ts` re-exports `src/generated/schema.ts`
- `src/shared/` contains 14 vendored runtime files (base-classes, lifecycle-events, event-bus.protocol, types/drizzle, constants/tokens) — these are hand-fixed workarounds for upstream codegen bugs, not the current codegen output.

### Generated files that were hand-edited (will clobber on regen without upstream fixes merged)

See `docs/codegen-upstream-issues.md` for the full 7-issue list with root causes. Summary of local edits:
- 3 entity files got `external_id_tracking` columns added by hand (`account.entity.ts`, `contact.entity.ts`, `opportunity.entity.ts`)
- `account.entity.ts` self-FK import removed + relation key renamed to `parentAccount`
- `opportunity_contact.entity.ts` import paths fixed (one `..` too many)
- `src/generated/modules.ts` + `src/generated/schema.ts` include the junction (barrel writer ignores `relationships/` upstream)
- `src/shared/constants/tokens.ts` uses `export *` so `EVENT_BUS` re-exports
- 14 vendored files in `src/shared/` (instead of re-exports) to sidestep the dual-drizzle type clash

### Runtime environment (not committed — re-create on the new machine)

**Postgres in Docker:**
```bash
docker run -d --name dealbrain-v2-postgres \
  -p 54322:5432 \
  -e POSTGRES_PASSWORD=pass \
  -e POSTGRES_DB=dealbrain_v2 \
  postgres:16-alpine
```

**Push schema:**
```bash
cd dealbrain-v2
DATABASE_URL=postgresql://postgres:pass@localhost:54322/dealbrain_v2 bunx drizzle-kit push --force
```

**Boot app:**
```bash
DATABASE_URL=postgresql://postgres:pass@localhost:54322/dealbrain_v2 bun src/main.ts
```

**Smoke test:**
```bash
curl http://localhost:3000/accounts              # → HTTP 200 []
curl http://localhost:3000/contacts              # → HTTP 200 []
curl http://localhost:3000/opportunities         # → HTTP 200 []
curl http://localhost:3000/opportunity_contacts  # → HTTP 200 []
curl http://localhost:3000/field_definitions     # → HTTP 200 []
curl http://localhost:3000/field_values          # → HTTP 200 []
```

All 6 endpoints verified green on 2026-04-18.

---

## Codegen-patterns upstream — 6 PRs ready, zero pushed

**Worktree:** `../codegen-patterns-upstream-fixes/`
**Main checkout:** `../codegen-patterns/` on branch `fix/clean-lite-ps-honor-backend-src` (commit `a33b8c2` — this contains PR 1, also unpushed).
**Origin:** `github.com/pattern-stack/codegen-patterns`.

### The stack (bottom-up; base is `origin/main`)

| # | Branch | Commit | Summary |
|---|---|---|---|
| 1 | `fix/clean-lite-ps-honor-backend-src` | `a33b8c2` | Scaffold/templates/barrel-generator honor `paths.backend_src` end-to-end. Default is now `src`. |
| 2 | `fix-issue-01-external-id-tracking` | `4efed2a` | `external_id_tracking` behavior fields actually land on the entity pgTable. |
| 3 | `fix-issue-02-06-self-fk` | `4a7934c` | Self-referential belongs_to: no self-import, relation key derived from FK column base name. |
| 4 | `fix-issue-03-tokens-shim` | `fead21b` | Tokens shim uses `export *` so `EVENT_BUS` re-exports. |
| 5 | `fix-issue-04-05-junction-generation` | `6b3f795` | Junction template import depth fixed; barrels scan `relationships/` and include junctions. |
| 6 | `fix-issue-07-vendor-runtime` | `285f3d5` | `project init` vendors runtime files instead of re-exporting — fixes the dual-drizzle type clash. CONSUMER-SETUP.md rewritten. |

### To push when ready

```bash
cd ../codegen-patterns-upstream-fixes
for b in fix/clean-lite-ps-honor-backend-src \
         fix-issue-01-external-id-tracking \
         fix-issue-02-06-self-fk \
         fix-issue-03-tokens-shim \
         fix-issue-04-05-junction-generation \
         fix-issue-07-vendor-runtime; do
  git push -u origin "$b"
done
# Then open PRs in GitHub, each based on the previous branch.
```

### Validation not done

The whole stack typechecks clean (`bunx tsc --noEmit` in the worktree) but has **not** been proven by regeneration. The proof step is:

1. Rebuild CLI (symlinked, so nothing to rebuild — just make sure `codegen` resolves to the worktree or a merged branch).
2. In a throwaway consumer dir: copy `dealbrain-v2/entities/` + `relationships/` in, run `codegen project init --yes --with-tsconfig`, then `codegen entity new --all --force`, then `codegen relationship new --all --force`.
3. `diff -r <throwaway>/src/modules/ dealbrain-v2/src/modules/`. After PR 6, the diff should be empty (or reduced to only things we explicitly changed beyond the upstream fixes).

The `codegen` bin (`/Users/dug/.bun/bin/codegen`) is symlinked to the **main checkout**, not the worktree. To validate you either (a) merge branches into the main checkout's current branch, or (b) temporarily re-point the symlink:

```bash
ln -sfn /Users/dug/Projects/sandbox/codegen-patterns-upstream-fixes/src/cli/index.ts /Users/dug/.bun/bin/codegen
```

---

## Next work queue (priority order)

1. **Draft ADR-13 + ADR-14** in `specs/` — lock in the EAV+base-class pattern before hand-writing it. ADR-13: EAV dual-write belongs on `CrmEntityRepository<T>` (base repo), not the service. ADR-14: family-level hand-written base classes are a codegen extension point; the right fast-follow is a `synced_crm` family or `eav: true` behavior in codegen-patterns.
2. **Hand-write `CrmEntityRepository<T>` + `CrmEntityService<T>`** in `src/shared/base-classes/`. Task #6.
3. **Rewire generated CRM repos/services** (account, contact, opportunity) to extend the new bases. Task #7.
4. **Fill in `via:` queries** in `contact.yaml` / `opportunity.yaml` — category-a cross-table queries (e.g. `ContactService.findByOpportunity`) that codegen can handle declaratively.
5. **Upstream (fast-follow):** propose `synced_crm` family (or `eav: true` behavior) in codegen-patterns so CrmEntityRepository wiring is generated, not hand-written per entity.
6. **Upstream (fast-follow):** `use_cases.generate: [create, update, delete]` YAML flag — codegen generates trivial write use cases; hand-writes only the composition/workflow ones.
7. **Upstream (fast-follow):** L1 + L2 test scaffolding. L1 = `codegen project init --with-tests` drops vitest + TestContainers harness. L2 = per-entity smoke integration test. Worth its own ADR.
8. **Validate upstream fixes** by regenerating into a throwaway consumer and diffing against dealbrain-v2.
9. **Sync pipeline (Stack 2 of the spec)** — `ICrmPort`, canonical models, Salesforce REST/Bulk clients, `SyncCrmEntitiesUseCase`. This is the actual sync engine, multi-week scope.

---

## What's still missing from dealbrain-v2

- No tests (vitest not wired up). Blocked on codegen test scaffolding or hand-authored.
- No auth, no tenancy enforcement — endpoints are wide open. Out of scope for now; companies will want their own auth.
- No create/update/delete use cases — codegen only scaffolded reads. Will be resolved by next-queue item 6 or hand-written.
- No CRM port or sync engine — Stack 2 of the spec.
- `CrmEntityRepository<T>` / `CrmEntityService<T>` — scaffolded but generic, no EAV dual-write yet. Next-queue items 2–3.

---

## Quick-start on the new machine

```bash
# 1. Clone or sync all three repos as siblings
cd <sandbox-root>
git clone <dealbrain-v2-remote-or-folder> dealbrain-v2
git clone <codegen-patterns-remote-or-folder> codegen-patterns
# Restore the worktree:
cd codegen-patterns
git worktree add ../codegen-patterns-upstream-fixes fix-issue-07-vendor-runtime

# 2. Install deps
cd ../dealbrain-v2
bun install

# 3. Stand up Postgres + push schema (see Runtime environment above)

# 4. Verify
DATABASE_URL=postgresql://postgres:pass@localhost:54322/dealbrain_v2 bun src/main.ts
# curl http://localhost:3000/accounts → []
```
