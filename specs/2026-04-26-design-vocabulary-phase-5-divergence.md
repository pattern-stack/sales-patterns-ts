# Design Vocabulary — Phase 5: reference divergence resolution

**Status:** Plan. Eight issues (DESIGN-1..8) partitioned by file ownership so a
parallel agent fleet can run without merge conflicts.

## 1. Context

Reference designs (3 screenshots, 2026-04-26 evening) show the original
intent for `pattern-stack / jobs & events`. Current implementation is
~70% there on tokens/atoms/theme; the remaining ~30% is structural — drawer
information architecture, table column semantics, page header chrome, and
topbar search/live placement. Visual evidence captured at
`screenshots/2026-04-26-events-rollup-review/` (current) and the three
reference shots logged in PR #51 conversation.

Companion to:
- `2026-04-24-design-vocabulary.md` (vocabulary contracts, phases 1–4 done)
- `2026-04-26-audit-tier-consumer-migration.md` (independent — schema/event
  work, no UI conflict)

## 2. Divergences (groomed)

### Drawer — biggest gap

Both jobs and events drawers currently render a generic "Correlation trace"
header + flat node list. Reference has per-entity drawer identity
(`on_webhook_stripe` / `invoice.paid` as the H1) and structured sections:
- **Events drawer** — TRACE (event/job hierarchy with indented children),
  BRIDGE DELIVERIES, EVENT BODY (JSON), METADATA.
- **Jobs drawer** — TIMELINE (queued/ran Gantt strip), LIFECYCLE phases
  (Enqueued → Started → Completed with the triggering event nested under
  Started), METADATA.
- Both — correlation card with `open trace →` action and causation/trigger
  chain (`triggered by: stripe.webhook` / `emitted by: on_webhook_stripe (from stripe.webhook)`).

### Tables

- **Events table** has wrong-domain `Status` column (events don't have
  status — that's job semantics) and a `Correlation` column the drawer
  renders better. Missing: `↑ emitted N jobs` / `↓ inbound N jobs`
  direction+count cell, inline `← from ?K9Q` causation hint when this
  event was emitted by another job in the same correlation, and relative
  timestamps ("4s ago").
- **Jobs table** column order has Status third instead of leading;
  missing `Trigger` column showing `event evt_…` / `parent run_…`
  provenance; Scope renders full integration UUID instead of compact
  `tenant/scope`.

### Page headers + filter row

- Title is centered with a subtitle paragraph + horizontal rule, taking
  ~25% of vertical space. Reference is left-aligned, inline metadata
  (`19 runs`, `14 · last 60s`), no rule.
- Filter row is two stacked rows. Reference is one row: search input +
  inline `pool:` chips.
- Pool chip set always shows all 7 pools plus a duplicate `All pools`
  chip. Reference shows page-relevant pools only and uses
  empty-selection-means-all.
- Jobs page is missing the `status:` quick-filter row with counts
  (`● running 3`, `● waiting 1`, etc.).

### Topbar

- Generic global search ("Search models, tests, jobs, and components…")
  instead of entity search ("find by correlation / event / job id…").
- Time-range pill + live indicator live in the page body; reference has
  them in the topbar.

### Cross-cutting

- Background is clean white; reference is warm paper `#f7f5f2`.
- Row density is looser than reference (~12-14 visible rows vs 18-19).
- Chip atoms are filled at uniform weight; reference uses ghost outline
  for inactive, filled for active.

## 3. Issue partition (file ownership)

Each issue **owns** a fixed set of files. No two open issues touch the
same file. Where consumers depend on a producer, ordering is annotated.

### Single-file owners (parallelizable)

| ID | Title | Owns |
|---|---|---|
| **DESIGN-1** | Drawer redesign (events + jobs identity, structured sections) | `frontend/src/organisms/CorrelationTraceDrawerMount.tsx` |
| **DESIGN-2** | TraceRow hierarchy (event vs job glyph, parent/child indent, status surfacing) | `frontend/src/molecules/TraceRow.tsx` |
| **DESIGN-3** | Events table reshape (drop Status+Correlation, add direction+jobs-count, causation inline, relative time) | `frontend/src/organisms/EventsTable.tsx` |
| **DESIGN-4** | Jobs table reshape (status-leading order, Trigger column, relative time, compact Scope) | `frontend/src/organisms/JobsTable.tsx` |
| **DESIGN-5** | Events page header + filter row collapse | `frontend/src/pages/EventsPage.tsx` |
| **DESIGN-6** | Jobs page header + filter row + status quick-filter | `frontend/src/pages/JobsPage.tsx` |
| **DESIGN-7** | Topbar entity-search + time-range + live placement | `frontend/src/main.tsx` + new `frontend/src/organisms/TopBar.tsx` |
| **DESIGN-8** | Cross-cutting tokens (warm paper bg, density scale, chip ghost/filled variants) | `frontend/src/app/theme-chalky-primary.css`, `frontend/src/app/theme-chalkboard.css`, `frontend/src/atoms/tokens.ts`, `frontend/src/atoms/Chip.tsx` |

### Dependencies

```
Wave 1 (start in parallel):       DESIGN-2, DESIGN-3, DESIGN-4, DESIGN-8
Wave 2 (start when wave 1 lands): DESIGN-1 (consumes TraceRow API), DESIGN-5, DESIGN-6
Wave 3 (last):                    DESIGN-7 (extracts time-range/live from page headers — needs DESIGN-5/6 stable)
```

Wave 2's DESIGN-5 / DESIGN-6 consume tables — they don't change column
internals (those are in DESIGN-3/4) but they wrap the table in a new page
header + filter row. The contract between page and table is the
`<EventsTable />` / `<JobsTable />` props surface; lock that surface
during DESIGN-3/4 specs so DESIGN-5/6 can compose against a stable
interface.

DESIGN-7 is a topbar **takeover** — it removes the time-range and live
indicator from page headers (DESIGN-5/6 land first so the takeover is a
straight delete from those pages, not a coordination problem).

DESIGN-1 consumes TraceRow. If DESIGN-2 changes the prop surface
materially, DESIGN-1 picks up the new API at integration. Spec for
DESIGN-2 must publish the final `TraceRowProps` interface so DESIGN-1's
spec can reference it.

## 4. Fleet execution

Two modes, both viable. Pick per issue based on agent appetite for
infrastructure setup.

### Mode A — single repo, file-disjoint partition (default)

All 8 agents work in the same checkout, each on its own branch off
`feat/design-vocabulary-events`. The file-ownership matrix above guarantees
no two agents touch the same file. Per-wave coordination:

- Wave 1: spawn 4 agents in parallel. Each opens a branch, each lands a
  PR. Merge order doesn't matter (disjoint files).
- Wave 2: spawn after wave 1's 4 PRs land. Same rules.
- Wave 3: spawn after wave 2.

**Risk:** if an agent strays outside its owned files, it conflicts with
a sibling. Mitigation: each issue spec includes a hard `Owns:` line that
the builder must echo back before implementing (echo-back guard pattern,
memory: `feedback_echo_back_guard.md`).

### Mode B — worktree per agent (when long-running or shared shells matter)

Spawn each agent into its own worktree under `.claude/worktrees/design-N-<slug>`.
Pre-existing pattern; the repo already has `.claude/worktrees/` populated
from prior work.

**Port allocation problem:** sales-patterns doesn't have a clean
multi-instance port story. Backend defaults to `9100`, frontend to
`4000`. If two worktrees try to `pts dev` simultaneously, the second
fails with EADDRINUSE.

**Proposed minimal strategy** (this PR, document in `docs/fleet-port-allocation.md`):

- Add `WORKTREE_INDEX` env var (0..N), default 0.
- `apps/backend/src/main.ts`: `port = parseInt(env.BACKEND_PORT) + (parseInt(env.WORKTREE_INDEX) || 0)`.
- `frontend/vite.config.ts`: `server.port = 4000 + (parseInt(env.WORKTREE_INDEX) || 0)`.
- Frontend proxy reads `BACKEND_PORT` already; just respect the offset.
- Agent spawn writes `.env.local` in the worktree with `WORKTREE_INDEX=<N>`.
- Postgres + Redis stay shared across worktrees (single docker-compose
  stack at `:6432` / `:6479`). Schema is shared — fine for design-only
  PRs that don't touch migrations. **If a design issue ever needs a
  schema change, it must NOT use Mode B** (would conflict with siblings'
  shared DB). Flagged in each issue's "constraints" section.

For this Phase 5 work, **Mode A is preferred** — every issue is
frontend-only, no schema changes, file-disjoint, and the agents don't
need running servers (browser-pilot agent can spin a single dev server
shared across iterations).

### Validation cadence

After each wave:
1. Pull all merged PRs into a single integration branch.
2. browser-pilot screenshots `/events`, `/events?corr=<uuid>`, `/jobs`,
   `/jobs?corr=<uuid>` against current themes (chalky-primary +
   chalkboard).
3. designer agent produces a one-page diff vs reference.
4. Open follow-up issues for any divergence still visible.

## 5. Per-issue spec template

Each GitHub issue follows this skeleton (so the fleet can self-direct):

```markdown
**Owns:** <file path(s)>
**Wave:** 1 | 2 | 3
**Depends on:** <DESIGN-N | none>
**Reference:** PR #51 conversation, screenshots posted 2026-04-26

## Goal
<one paragraph>

## Reference vs current
<tabular diff for the slice this issue owns>

## Acceptance
- [ ] <visual ACs>
- [ ] <component-API ACs if Wave 1>
- [ ] tests green (`pnpm test --filter frontend`)
- [ ] no files outside `Owns:` modified

## Out of scope
<adjacent issues in the partition that this MUST NOT touch>
```

## 6. References

- Reference designs: PR #51 conversation, screenshots posted 2026-04-26
  18:33–18:38 PT.
- Current state: PR #51 (merged work) + screenshots in
  `screenshots/2026-04-26-events-rollup-review/`.
- Phase 1–4 contracts:
  - `specs/2026-04-24-design-vocabulary.md`
  - `specs/2026-04-24-design-vocabulary-phase-1-contracts.md`
  - `specs/2026-04-25-design-vocabulary-phase-2-contracts.md`
  - `specs/2026-04-25-design-vocabulary-phase-3-contracts.md`
- Companion (no overlap): `specs/2026-04-26-audit-tier-consumer-migration.md`
- Memory: `feedback_echo_back_guard.md`, `feedback_design_loop_pattern.md`.
