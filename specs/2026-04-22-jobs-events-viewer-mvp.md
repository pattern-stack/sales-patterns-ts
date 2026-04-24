# Jobs & Events Viewer — MVP

- **Status:** Draft
- **Authors:** Dug (+ Claude)
- **Date:** 2026-04-22
- **Related:**
  - Prototype: `Jobs and Event System/` (design artifact — HTML + React-via-Babel)
  - Foundation pkg: `@pattern-stack/frontend-patterns` (repo `pattern-stack/frontend-patterns`, current `0.2.0-alpha.11`)
  - Codegen output: `frontend/src/generated/` (api + collections for job, conversation, agent-run)
  - Backend: `src/shared/observability/stack-status.{service,controller}.ts` (new), `src/shared/subsystems/jobs/*`
  - Memory: `project_frontend_patterns_is_foundation.md`

## 1. Problem & goal

The Jobs & Events domain (jobs subsystem, events/bridge, pools, correlations) is fully instrumented server-side but has **no UI**. The Claude-designed prototype in `Jobs and Event System/` proves out the information architecture — five views (Overview, Events, Jobs, Pools, Bridge) + a global correlation-trace drawer — on mocked data, in a single HTML page with inline styles.

**Goal:** ship an MVP viewer in `frontend/` that:

1. Consumes `@pattern-stack/frontend-patterns` as the substrate (atoms, templates, routing, theming, auth, TanStack Query wiring). We do **not** port v1's atomic library. (See memory: v1's lib was built instead of this pkg — we do not repeat that choice.)
2. Ships **Overview + Events + Jobs** end-to-end on real data (defer Pools + Bridge to v2).
3. Preserves the prototype's visual language ("Chalky Primary" palette) as a *theme* mapped onto the pkg's 8-palette contract — **no parallel token system**.
4. Pulls real data from the jobs subsystem (`job_runs`) and events outbox (`domain_events`) via thin new `/api/observability/*` endpoints. *Note:* the generated `frontend/src/generated/collections/job.ts` is a codegen-patterns build-orchestration `Job` entity — **not** our `job_run`. A3 adds a dedicated `GET /api/observability/jobs` for the viewer.
5. Is verifiable with the `/browser` skill in both headed (user's session) and headless (CI-style) modes.

## 2. Non-goals

- Porting 100% of the prototype. Pools (heatmap) + Bridge (flow diagram) are explicit v2.
- Replacing or forking `@pattern-stack/frontend-patterns`. Gaps → upstream issues first.
- Authoring new design tokens outside the pkg's palette contract.
- Realtime streaming (SSE/WS). MVP uses polling via TanStack Query (`refetchInterval: 3000`).
- Write actions (retry / cancel a job). Read-only MVP.

## 3. Non-negotiables

- **Toolchain: bun only.** No `npm`, no `pnpm`. `bun.lock` is the committed lockfile. Canonical commands per layer: **frontend** `bun run lint`, `bun run typecheck`, `bun run test`, `bun run build`, `bun run dev`; **backend** `bun test` + `just test`; **root** `pts dev` for both services.
- **Atomic layering:** `atoms → molecules → organisms → features → pages`. Never skip a layer. Dealbrain-specific atoms live in `frontend/src/atoms/`; generic primitives come from `@pattern-stack/frontend-patterns`.
- **One theme, no parallel tokens.** "Chalky Primary" is a `data-theme` attribute + CSS var overrides on top of the pkg's palette contract.
- **ESLint design-system plugin enabled.** No raw hex in dealbrain-specific code.
- **Page = pkg template + organisms; organisms wrap pkg Table/etc. primitives directly.** `EnhancedDataTemplate` is mounted at the page level ONLY — organisms like `EventsTable` use pkg `Table` / rendering primitives, they do NOT re-mount `EnhancedDataTemplate` themselves (prevents double-template nesting).
- **Type-safe data only.** Everything flows through generated Zod schemas. No `any`.
- **Correlation primitive is `rootRunId`** (UUID, indexed first-class column on `job_runs`, upstream convention from codegen-patterns JOB-1). The prototype's `cor_xxx` prefix is **UX-only magic with no backend mapping** and is NOT used. URL params, API params, and DB paths all use the UUID. "Correlation" is kept as the user-facing word; `rootRunId` is the technical id.
- **Browser-verified before merge.** Each page ships with a `/verify`-driven validation record (see §8). Thresholds: a11y ≥ 90, perf ≥ 80, best-practices ≥ 90.
- **Deterministic seeds drive the browser gate.** A committed seed script (`bun scripts/seed-observability.ts`) inserts a known `rootRunId` + matching events + runs. It exports `SEEDED_ROOT_RUN_ID` as a TS constant imported by fixtures and validator probes alike.

## 4. Architecture

### 4.1 Directory layout (new)

```
frontend/
├── package.json                    (new — Vite app, not a library)
├── vite.config.ts  tsconfig.*.json  tailwind.config.js  postcss.config.js
├── eslint.config.js                (extends pkg's design-system plugin)
├── index.html
├── src/
│   ├── main.tsx                    createReactApp({ ... }).addRoutes(...)
│   ├── app/
│   │   ├── routes.tsx              TanStack-style route config via pkg router
│   │   ├── navigation.ts           NavigationConfig fed to createReactApp
│   │   └── theme-chalky-primary.css   token overrides on pkg palette vars
│   ├── generated/                  (existing — untouched by MVP)
│   ├── atoms/
│   │   ├── StatusDot.tsx           PoolChip.tsx  IdTag.tsx  CorrelationId.tsx
│   │   ├── Duration.tsx            Timestamp.tsx  LiveIndicator.tsx
│   │   └── index.ts
│   ├── molecules/
│   │   ├── SearchInput.tsx         (corr_/evt_/run_ prefix parser)
│   │   ├── TimeRangePicker.tsx     PoolLegend.tsx
│   │   ├── StatCard.tsx            TraceRow.tsx
│   │   └── index.ts
│   ├── organisms/
│   │   ├── EventsTable.tsx         JobsTable.tsx
│   │   ├── OverviewGantt.tsx       OverviewStats.tsx
│   │   ├── CorrelationTraceDrawer.tsx
│   │   └── index.ts
│   ├── features/jobs-events/
│   │   ├── hooks/                  useJobs, useEvents, useCorrelation, useOverviewStats
│   │   ├── api/                    thin wrappers over generated clients
│   │   └── types.ts                domain view-models (event, job, correlation-trace)
│   ├── pages/
│   │   ├── OverviewPage.tsx        EventsPage.tsx  JobsPage.tsx
│   │   └── (PoolsPage, BridgePage — v2, stubbed with "coming soon")
│   └── __fixtures__/               prototype data.js ported for Storybook/tests
```

### 4.2 Component ownership

| Layer | From pkg | Dealbrain adds |
|---|---|---|
| Atoms | Button, Card, Dialog, Input, Badge, Select, Sheet, Skeleton, Spinner, Table, Tabs | `StatusDot`, `PoolChip`, `IdTag`, `CorrelationId`, `Duration`, `Timestamp`, `LiveIndicator` |
| Molecules | AuthForm, SectionHeader, AppLayout, SidebarProvider | `SearchInput` (id-prefix parser), `TimeRangePicker`, `PoolLegend`, `StatCard`, `TraceRow` |
| Organisms | (providers, routing, theming) | `EventsTable`, `JobsTable`, `OverviewGantt`, `OverviewStats`, `CorrelationTraceDrawer` |
| Templates | `DashboardTemplate`, `EnhancedDataTemplate`, `ListPageTemplate` | — (custom template only if Gantt forces it — decision in §10) |
| App factory | `createReactApp`, `AuthProvider`, `QueryProvider`, `NavigationProvider` | `navigation.ts` config |

### 4.3 Theme mapping ("Chalky Primary")

Prototype tokens (`src/tokens.js` in the design dir) → pkg palette contract:

| Prototype | Pkg token | Hex |
|---|---|---|
| `T.bg` | `--background` | `#f4f6fb` |
| `T.surface` | `--card` / `--popover` | `#fbfcff` |
| `T.ink` | `--foreground` | `#2a2a3d` |
| `T.accent` (blueberry) | `--category-1` / `--primary` | `#5864d6` |
| `T.accent3` (lavender) | `--category-2` / `--secondary` | `#8b6bd9` |
| `T.accentMagenta` | `--category-3` / `--accent` | `#d4559a` |
| `T.accentYellow` (butter) | `--category-4` / `--warning` | `#c9a023` |
| `T.line`, `T.line2` | `--border`, `--input` | `#d9dff0`, `#c4cce5` |
| `T.status.failed.*` | `--destructive*` | rose tones |

Implementation: `src/app/theme-chalky-primary.css` sets `:root[data-theme="chalky-primary"] { --primary: ...; ... }`. Toggle via `createReactApp({ theme: "chalky-primary" })`. Fonts (`Inter`, `Newsreader`, `JetBrains Mono`, `Caveat`) declared once at root via `@import`.

**Pool colors stay a dealbrain concern.** Seven pools → a map in `atoms/PoolChip.tsx` referencing pkg category tokens where possible (`events_inbound` → `category-1`, `events_change` → `category-2`, etc.). No raw hex.

### 4.4 Data flow

```
User ─▶ Page ─▶ feature hook ─▶ axios client (typed against backend DTOs)
                   │
                   └─▶ TanStack Query (polling 3s for "live" views)
```

All three observability endpoints are thin REST surfaces on `src/shared/observability/`:

- **Events:** `GET /api/observability/events?rootRunId&poolId&direction&since&limit&cursor` — selects from `domain_events` (outbox; already indexed on `(pool, status, occurred_at)`). `rootRunId` filter uses jsonb path `metadata->>'rootRunId'`. No new persistence layer (spec §10 Q4 resolved — see below).
- **Jobs:** `GET /api/observability/jobs?poolId&status&since&limit&cursor` — selects from `job_runs` directly. The generated `frontend/src/generated/collections/job.ts` is a different `Job` entity (build-orchestration; fields `repo_url`, `issue_number`, `current_phase`) and is **not** used by the viewer. A3 adds this dedicated endpoint.
- **Correlations:** `GET /api/observability/correlations/:rootRunId` — stitched timeline. Uses first-class `job_runs.root_run_id` for the jobs side (indexed, existing `findByRootRunId` pattern from upstream) and `metadata->>'rootRunId'` jsonb path on `domain_events`. Returns `{ events, jobs, timeline, summary }`.
- **Overview stats:** derived from the events + jobs endpoints; no new backend needed for MVP.

**`rootRunId` propagation (small new convention, delivered inside A2):** events emitted within a job run context carry `metadata.rootRunId = ctx.run.rootRunId`. Events emitted outside any run context have no rootRunId and simply don't appear in correlation traces — acceptable for MVP. The A2 builder greps event-emitter call sites (`src/shared/subsystems/bridge/**`, `src/shared/subsystems/jobs/**`) and wires this through; scope is ~5–10 touch points, no schema change.

Live indicator: `useQuery({ refetchInterval: 3000, refetchIntervalInBackground: false })`. Upgrade to SSE in v2.

### 4.5 Routing & global state

- Router: `react-router-dom` v7 (bundled in pkg) with the pkg's `createReactApp` wiring.
- Routes:
  - `/` → redirect `/overview`
  - `/overview` `/events` `/jobs` `/pools` `/bridge`
  - **Correlation drawer as search-param:** `?corr=<uuid>` on any route opens `CorrelationTraceDrawer` as an overlay (deep-linkable). Param name stays `corr` for UX; value is the `rootRunId` UUID.
  - **Focus deep-link:** `/events?focus=<uuid>`, `/jobs?focus=<uuid>` scrolls and highlights. Value is the event/run UUID.
- **Drawer mount point is owned by A1.** `frontend/src/app/routes.tsx` (or `main.tsx`) includes a stable `<CorrelationTraceDrawerMount />` wrapper that A1 ships as a stub (renders null). A3 replaces only the stub's internals — A3 does NOT edit `routes.tsx` / `main.tsx`.
- Nav state (expanded/collapsed) persisted via the pkg's `SidebarProvider`. Pkg `SidebarProvider` exposes boolean expand/collapse only (no resizable width in `0.2.0-alpha.11`); if the viewer needs resize, A4 introduces `ResizableSidebar` locally + files upstream issue. Confirmed in §10.
- **Topbar `SearchInput` accepts a UUID; does NOT parse prototype's `cor_` / `evt_` / `run_` prefixes** (those do not correspond to real id formats — see §3 correlation-primitive non-negotiable). Behavior: paste a UUID → sets `?corr=<uuid>` on the current route, opening the drawer. Focus on a specific event/run is via row-click → `?focus=`, not the topbar. This is a scope reduction from the prototype in exchange for a correct backend mapping.

## 5. Delivery — 4 PRs

Each PR is independently mergeable and browser-verified before handoff.

### Stack A1 — Scaffold + theme + atoms + e2e harness
- `bun init` in `frontend/`, install pkg + peers, Vite + Tailwind + ESLint. **Toolchain: bun only** (per §3).
- Wire `createReactApp`, empty routes, one blank `/overview` page rendering `DashboardTemplate`.
- Ship `theme-chalky-primary.css`, toggle wired.
- Atoms: `StatusDot`, `PoolChip`, `IdTag`, `CorrelationId`, `Duration`, `Timestamp`, `LiveIndicator` + Vitest-RTL smoke per atom with a11y asserts.
- `CorrelationId` atom accepts a UUID (not a `cor_` prefix) — visible text is a truncated UUID with copy-on-click.
- **Ship `<CorrelationTraceDrawerMount />` stub** at app root so A3 never needs to edit `routes.tsx` / `main.tsx`.
- **Ship `frontend/e2e/` Playwright harness** (empty — `playwright.config.ts`, `smoke.spec.ts` that visits `/overview` and asserts 200). A2/A3/A4 append spec files; do not scaffold the harness.
- **Browser gate:** `/verify http://localhost:3500/overview` — loads, zero console errors, a11y snapshot + screenshot + network + lighthouse (a11y ≥ 90, perf ≥ 80, best-practices ≥ 90).

### Stack A2 — Events page end-to-end + rootRunId propagation
- Backend: `GET /api/observability/events` (filters: `rootRunId`, `poolId`, `direction`, `since`, `limit`, `cursor`) + codegen regen.
- **rootRunId propagation wiring:** grep + update event-emitter call sites in `src/shared/subsystems/bridge/**` and `src/shared/subsystems/jobs/**` to write `metadata.rootRunId = ctx.run.rootRunId` when emitting within a run context. No schema change.
- **`bun scripts/seed-observability.ts`** — commits a deterministic seed chain: a single `SEEDED_ROOT_RUN_ID` UUID, two `job_runs` sharing it, three `domain_events` with matching `metadata.rootRunId`. Idempotent. Exported TS constant used by fixtures + validator probes + A3.
- Feature hook `useEvents`, molecules (`SearchInput`, `TimeRangePicker`, `PoolLegend`), organism `EventsTable` (wraps pkg `Table` primitive, NOT `EnhancedDataTemplate`).
- `EventsPage` mounts `EnhancedDataTemplate` at page level, containing `EventsTable` organism.
- URL-state search params; focus deep-link `?focus=<uuid>`.
- **Browser gate:** `/verify http://localhost:3500/events` — table renders ≥ 60 events (prototype `data.js` has 60), filters change URL, `?focus=<uuid>` highlights row. Lighthouse a11y ≥ 90, perf ≥ 80, best-practices ≥ 90.

### Stack A3 — Jobs page + correlation drawer
- Backend: `GET /api/observability/jobs` (list jobs — NOT the generated Job collection, which is the wrong entity) + `GET /api/observability/correlations/:rootRunId` (stitched timeline).
- Correlation SQL: `SELECT * FROM job_runs WHERE root_run_id = $1` (first-class indexed column — no jsonb extraction) JOINED with `SELECT * FROM domain_events WHERE metadata->>'rootRunId' = $1`.
- `useJobs` wraps `GET /api/observability/jobs`; `useCorrelation(rootRunId)` wraps the correlation endpoint.
- `JobsTable` organism — wraps pkg `Table` primitive.
- `CorrelationTraceDrawer` organism — fills A1's `<CorrelationTraceDrawerMount />` stub; driven by `?corr=<uuid>` search param; uses pkg `Sheet` primitive.
- `TraceRow` molecule with `data-testid="trace-row"`; drawer close button `data-testid="drawer-close"` — stable Playwright selectors.
- Topbar `SearchInput` UUID routing: paste UUID → `?corr=<uuid>` on current route (opens drawer). No `cor_/evt_/run_` prefix magic.
- **Browser gate:** `/verify http://localhost:3500/jobs?corr=${SEEDED_ROOT_RUN_ID}` — drawer opens, trace rows render in correct order, click-through navigation works. Lighthouse a11y ≥ 90, perf ≥ 80, best-practices ≥ 90.

### Stack A4 — Overview page
- `OverviewStats` (stat cards: jobs/hr, error rate, p95 duration, active correlations).
- `OverviewGantt` (last-1h lane view; each lane = pool; blocks = job runs).
- Decision point: does `DashboardTemplate` accommodate the gantt, or do we need `OverviewTemplate`? Start inside `DashboardTemplate`; extract only if needed (§10).
- Time-range picker at page level wires all children.
- **Browser gate:** `/verify http://localhost:3500/overview` + lighthouse a11y ≥ 90.

**Pools + Bridge** = Stack A5 (explicit v2, not part of MVP merge).

## 6. Build / delegation plan

Topology matches the CRM stack pattern — one coordinator, one builder per stack, parallelized where independent.

```
coordinator (this session's orchestrate handoff)
├─ A1 builder            atoms + theme + scaffold  (blocks A2, A3)
├─ A2 builder            Events + backend endpoint  (parallel with A3 after A1)
├─ A3 builder            Jobs + correlation drawer  (parallel with A2 after A1)
└─ A4 builder            Overview (blocks on A2/A3 hooks)
```

Each builder owns backend + frontend for its slice (no split-team ping-pong). Validator runs lint + typecheck + tests + **`/verify` against the ephemeral dev server** per stack.

## 7. Testing strategy

| Layer | Tool | What |
|---|---|---|
| Atoms | Vitest + RTL | Render + a11y attrs (e.g., `StatusDot` has `role="status"`, `aria-label`) |
| Molecules | Vitest + RTL | Interaction (SearchInput prefix routing, TimeRangePicker emits range) |
| Organisms | Vitest + RTL w/ MSW | Renders from fixture data, filters apply, empty / loading / error states |
| Features (hooks) | Vitest | Query-key shape, refetch behavior |
| Integration (page) | Playwright (via `@pattern-stack/frontend-patterns` playwright config, or standalone) | Page loads, cross-page navigation, drawer open/close, deep-links |
| Visual + runtime | `/browser` skill | See §8 |

Fixtures: port `Jobs and Event System/src/data.js` into `src/__fixtures__/` typed against generated Zod schemas. Single source of truth for tests and Storybook.

## 8. Browser-based validation (per-stack gate)

Each stack must pass a `/verify`-driven validation record before the PR is marked ready. The `browser` skill gives us both modes:

- **Headed (`chrome-devtools` MCP)** — user's browser, real session, used locally by the builder / reviewer to do interactive validation while the dev server is running (`pts dev`).
- **Headless (`playwright` MCP)** — independent automated run, used by the validator in CI-style and stored as evidence on the PR.
- **Lighthouse** — perf + a11y scores on the shipped page.

**Per-stack validation record (attached to each PR):**

```
/verify http://localhost:3500/<path>

Required artifacts in the PR body:
- Screenshot (headless playwright) of the primary view
- Accessibility snapshot (take_snapshot) — structured a11y tree
- Console log excerpt — zero errors, zero warnings tolerated for ours
- Network tab excerpt — all queries 200, no unexpected 4xx/5xx
- Lighthouse scores: a11y ≥ 90, perf ≥ 80, best-practices ≥ 90
```

**Reviewer flow:**
1. Start dev (`pts dev` → backend `:9100`, frontend `:4000`; was `:9000`/`:3500` in the initial draft — moved off 9000 because Docker Desktop's `cslistener` squats it on macOS).
2. `/verify http://localhost:3500/<path>` → confirm headless artifacts match.
3. `/browse <instruction>` for any interactive probes the PR body calls out (e.g., "paste `cor_abc` into the search bar, confirm drawer deep-links").
4. If visual regression: screenshot vs. the prototype HTML (`Jobs and Event System/Jobs and Events Viewer.html` served locally for reference).

**Regression harness:** Playwright specs in `frontend/e2e/` per page + a root-level script that runs them against both `:3500` (real app) and a locally served prototype baseline for visual comparison. This lives in the repo, not the PR body.

## 9. Rollout

- Flag: none. MVP ships unguarded; it's read-only and internal.
- Auth: reuse `@pattern-stack/frontend-patterns` `AuthProvider`. For dev, the backend's current dev bypass is fine; production auth onboarding tracked separately.
- Deploy: frontend built as static assets, served by the existing API container or a sibling (decision out of scope for this spec; default to sibling, document in §10).

## 10. Open questions

### Resolved (from reviewer rounds 2026-04-23)

- **Q2 Nav width persistence (RESOLVED):** pkg `0.2.0-alpha.11` `SidebarProvider` exposes only `{ isExpanded, setIsExpanded, toggleSidebar }` — boolean, not resizable. A1 uses the pkg's default; A4 introduces `ResizableSidebar` locally only if the gantt layout demands it + files upstream issue.
- **Q4 Events backend shape (RESOLVED):** `domain_events` outbox table is already persisted + indexed on `(pool, status, occurred_at)` (see `src/shared/subsystems/events/domain-events.schema.ts`). No new persistence layer.
- **Q-correlation Primitive (RESOLVED):** prototype's `cor_xxx` is UX-only invention with no backend mapping. Upstream codegen-patterns already defines `rootRunId` (UUID, indexed on `job_runs`, `findByRootRunId` APIs present). Events propagate it via `metadata.rootRunId` jsonb path (wired in A2). URL keeps `?corr=` as UX-facing param; value is UUID. Memory updated in `project_frontend_patterns_is_foundation.md` companion.
- **Q-jobs-collection (RESOLVED):** `frontend/src/generated/collections/job.ts` is the codegen-patterns build-orchestration `Job` entity — wrong shape for the viewer. A3 adds a dedicated `GET /api/observability/jobs` endpoint.
- **Q6 ESLint severity (RESOLVED):** error severity in our config (A1 spec §7 pins rule IDs from upstream).

### Still open

1. **Does `DashboardTemplate` handle the Overview gantt, or do we need an `OverviewTemplate`?** Start inside `DashboardTemplate`; extract only if layout fights us. Document outcome in A4 PR body.
2. **`@pattern-stack/frontend-patterns` alpha drift** — pin `0.2.0-alpha.11` exactly. If we hit API breakage mid-build, pin to last-known-good and track upstream.
3. **Deploy target for `frontend/`** — static + API container vs. sibling vs. Vercel? Defer; MVP runs locally via `pts dev`.

## 11. Out of scope / deferred

- Pools (heatmap) + Bridge (flow diagram) — Stack A5.
- Write actions (retry, cancel, replay).
- SSE/WS live stream.
- Tenant switcher in the topbar (single-tenant MVP).
- Storybook (optional; pkg provides; only if a builder wants it for atom iteration).
- Porting the "Others" view (`view-others.jsx`) — it's a design-scratch area with no backend correlate.

## 12. Definition of done

- `frontend/` builds, typechecks, lints, tests green.
- Three pages (`/overview`, `/events`, `/jobs`) live against real data with polling.
- Correlation drawer opens from the topbar search + from deep-links.
- "Chalky Primary" theme applied; ESLint design-system rule at error severity passes.
- Every page has the validation record from §8 attached to its PR.
- Memory updated to mark frontend MVP shipped + follow-ups doc opened for Pools/Bridge/SSE.
