# A2 — Events Page + /api/observability/events (Implementation Spec)

- **Status:** Draft (coordinator-data)
- **Date:** 2026-04-23
- **Parent spec:** `specs/2026-04-22-jobs-events-viewer-mvp.md` §5 Stack A2
- **Issue:** #35
- **Branch:** `feat/a2-events-page`
- **Depends on:** A1 (#34) merged; §10 Q4 answer posted on #35

## 1. Scope

End-to-end Events view:
- Backend `GET /api/observability/events` returning a filtered list of `domain_events` rows shaped for UI consumption.
- Frontend `EventsPage` at `/events` with filters (pool, correlation, time range), URL-state, `?focus=evt_...` highlight, polling every 3s.

Non-goals (A3 territory): correlation drawer, `/correlations/:id` endpoint, job/step stitching, topbar search routing.

## 2. Answer to §10 Q4 + correlation primitive (resolved)

### Events persistence (Q4)
Domain events are already persisted: `src/shared/subsystems/events/domain-events.schema.ts` → table `domain_events`, indexed on `(status, occurred_at)`, `(aggregate_id, aggregate_type)`, and `(pool, status, occurred_at)`. No new persistence layer.

### Correlation primitive (rootRunId)
**Parent spec §3 locks the convention: correlation ID = `rootRunId` (UUID).** Confirmed against upstream codegen-patterns (JOB-1 / JOB-3 / BRIDGE-4 specs + `findByRootRunId` APIs on job-run service). Neither `events.metadata` nor `job_runs.tags` contain `correlationId` in the codebase today — the prototype's `cor_xxx` is UX-only magic with no backend mapping.

**A2 implementation consequences:**
- API filter parameter is `?rootRunId=<uuid>` (NOT `correlationId`).
- SQL path: `metadata->>'rootRunId' = $1` (jsonb path on `domain_events.metadata` — column exists, permissive jsonb).
- DTO field name in `EventView` is `rootRunId: string | null`.
- **Propagation wiring (NEW deliverable inside A2):** grep event-emitter call sites in `src/shared/subsystems/bridge/**` and `src/shared/subsystems/jobs/**` and update each `publish()` call to set `metadata.rootRunId = ctx.run.rootRunId` when running inside a `JobRun` context. Events emitted outside any run context receive no rootRunId and simply never match a correlation filter — acceptable for MVP. Scope: ~5–10 touch points, no schema change, no test reshuffling beyond adding assertions that the emitted row contains `metadata.rootRunId`.

## 3. Backend

### 3.1 Location
`src/shared/observability/events.controller.ts` + `events.service.ts`, wired into `observability.module.ts` alongside `StackStatusController`.

**Backend global prefix verified:** `src/main.ts` does NOT call `app.setGlobalPrefix(...)`. The literal `@Controller('api/observability')` decorator therefore resolves to `/api/observability/...` at runtime. No double-prefix collision.

Not dev-only. `GET /api/observability/events` is available under normal runtime (no `NODE_ENV !== 'production'` gate) — it's read-only operator UI data. Auth: reuse the app's existing guard stack (same as any other controller); no bespoke auth.

### 3.2 Route
```
GET /api/observability/events
  ?rootRunId=<uuid>            (optional; matches metadata->>'rootRunId')
  ?poolId=<string>             (optional; maps to domain_events.pool — unknown values return empty list, not 400)
  ?direction=inbound|change|outbound  (optional)
  ?since=<ISO-8601>            (optional; default: now - 1h)
  ?limit=<int>                 (optional; default 100, max 500)
  ?cursor=<ISO-8601>           (optional; keyset pagination on occurred_at; see §3.4 for direction note)
```

Response:
```ts
{
  items: EventView[],
  nextCursor: string | null,   // ISO timestamp of the last (oldest) row returned when limit hit; used as next `?cursor=`
  generatedAt: string,         // ISO
}
```

Example `nextCursor` usage: page 1 returns newest 100 events, `nextCursor = "2026-04-23T12:34:00Z"` (occurredAt of the 100th/oldest row). Page 2 request: `?cursor=2026-04-23T12:34:00Z` returns the next 100 older events. Pagination proceeds backwards in time (newest first).

### 3.3 Zod DTO (new: `src/shared/observability/dto/event-view.dto.ts`)
```ts
export const EventViewSchema = z.object({
  id: z.string().uuid(),
  type: z.string(),
  aggregateId: z.string(),
  aggregateType: z.string(),
  pool: z.string().nullable(),
  direction: z.enum(['inbound', 'change', 'outbound']).nullable(),
  tenantId: z.string().nullable(),
  rootRunId: z.string().uuid().nullable(),  // from metadata.rootRunId (correlation primitive — parent §3)
  source: z.enum(['inbound', 'emitted']).nullable(),  // from metadata.source if present
  status: z.string(),                       // pending | processed | failed
  error: z.string().nullable(),
  payload: z.record(z.unknown()),
  metadata: z.record(z.unknown()).nullable(),
  occurredAt: z.string(),                   // ISO
  processedAt: z.string().nullable(),
});
export type EventView = z.infer<typeof EventViewSchema>;

export const EventsListQuerySchema = z.object({
  rootRunId: z.string().uuid().optional(),
  poolId: z.string().optional(),
  direction: z.enum(['inbound', 'change', 'outbound']).optional(),
  since: z.string().datetime().optional(),
  cursor: z.string().datetime().optional(),
  limit: z.coerce.number().int().min(1).max(500).default(100),
});

export const EventsListResponseSchema = z.object({
  items: z.array(EventViewSchema),
  nextCursor: z.string().nullable(),
  generatedAt: z.string(),
});
```

### 3.4 Service (`events.service.ts`)
Mirrors `StackStatusService` style: constructor-injects `DRIZZLE`, exposes one method.

```ts
@Injectable()
export class ObservabilityEventsService {
  constructor(@Inject(DRIZZLE) private readonly db: DrizzleDB) {}

  async list(q: EventsListQuery): Promise<EventsListResponse> {
    const since = q.since ? new Date(q.since) : new Date(Date.now() - 60 * 60 * 1000);
    const cursor = q.cursor ? new Date(q.cursor) : null;

    const rows = await this.db
      .select({
        id: domainEvents.id,
        type: domainEvents.type,
        aggregateId: domainEvents.aggregateId,
        aggregateType: domainEvents.aggregateType,
        pool: domainEvents.pool,
        direction: domainEvents.direction,
        tenantId: domainEvents.tenantId,
        metadata: domainEvents.metadata,
        payload: domainEvents.payload,
        status: domainEvents.status,
        error: domainEvents.error,
        occurredAt: domainEvents.occurredAt,
        processedAt: domainEvents.processedAt,
      })
      .from(domainEvents)
      .where(and(
        gte(domainEvents.occurredAt, since),
        cursor ? lt(domainEvents.occurredAt, cursor) : undefined,
        q.poolId ? eq(domainEvents.pool, q.poolId) : undefined,
        q.direction ? eq(domainEvents.direction, q.direction) : undefined,
        q.rootRunId
          ? sql`${domainEvents.metadata}->>'rootRunId' = ${q.rootRunId}`
          : undefined,
      ))
      .orderBy(desc(domainEvents.occurredAt))   // newest first; cursor paginates older via lt(occurredAt, cursor)
      .limit(q.limit);

    const items: EventView[] = rows.map((r) => ({
      id: r.id,
      type: r.type,
      aggregateId: r.aggregateId,
      aggregateType: r.aggregateType,
      pool: r.pool,
      direction: r.direction as EventView['direction'],
      tenantId: r.tenantId,
      rootRunId: (r.metadata?.rootRunId as string | undefined) ?? null,
      source: (r.metadata?.source as EventView['source'] | undefined) ?? null,
      status: r.status,
      error: r.error,
      payload: r.payload ?? {},
      metadata: r.metadata,
      occurredAt: r.occurredAt.toISOString(),
      processedAt: r.processedAt?.toISOString() ?? null,
    }));

    const nextCursor = items.length === q.limit ? items[items.length - 1].occurredAt : null;
    return { items, nextCursor, generatedAt: new Date().toISOString() };
  }
}
```

### 3.5 Controller (`events.controller.ts`)
```ts
@Controller('api/observability')
export class ObservabilityEventsController {
  constructor(private readonly service: ObservabilityEventsService) {}

  @Get('events')
  async list(@Query(new ZodValidationPipe(EventsListQuerySchema)) q: EventsListQuery)
    : Promise<EventsListResponse> {
    return this.service.list(q);
  }
}
```

Use the existing `ZodValidationPipe` pattern (lift from any `create-*.dto.ts` consumer — if none exists centralised, builder creates `src/shared/validation/zod-validation.pipe.ts` as a 10-line Nest pipe wrapping `schema.parse`).

### 3.6 Wiring
Extend `observability.module.ts`:
```ts
providers: [BridgeMetricsReporter, StackStatusService, ObservabilityEventsService],
controllers: [StackStatusController, ObservabilityEventsController],
exports: [BridgeMetricsReporter, StackStatusService, ObservabilityEventsService],
```

### 3.7 Backend tests
`src/shared/observability/__tests__/events.service.test.ts` — integration-first (real Postgres via TestContainers per CLAUDE.md):
1. Empty DB → `items: []`, `nextCursor: null`.
2. Seeded 5 events across 2 pools → filter by `poolId` returns only matching rows. Unknown `poolId` returns empty list (not 400).
3. Seeded event with `metadata: { rootRunId: '<uuid>' }` → `rootRunId` filter hits only the matching row; non-matching rows excluded.
4. `since` cutoff excludes older rows. Events with `occurredAt < since` absent.
5. `limit=2` + `cursor` keyset pagination: seed 5 events at known timestamps (t-0s, t-10s, t-20s, t-30s, t-40s). Page 1 (no cursor) returns [t-0s, t-10s], `nextCursor = t-10s`. Page 2 (`cursor=t-10s`) returns [t-20s, t-30s], `nextCursor = t-30s`. Page 3 returns [t-40s], `nextCursor = null`. Assert exact ordering.
6. Direction filter maps correctly (`inbound` / `change` / `outbound`).
7. **Propagation test (NEW — validates the rootRunId wiring):** publish an event via `DrizzleEventBus.publish()` from inside a simulated `JobRun` context (fixture job run with known `rootRunId`). Assert the row's `metadata.rootRunId === fixture.rootRunId`.

Controller smoke via existing backend e2e harness path (`src/shared/observability/__tests__/events.controller.e2e-spec.ts`): one happy-path `GET /api/observability/events` returning 200 with schema-valid body (validate via `EventsListResponseSchema.parse`).

## 4. Frontend

### 4.1 Codegen regen
After backend lands and is bootable, run `pts codegen` (or the appropriate codegen subcommand the A1 frontend scaffold wires into) to regenerate `frontend/src/generated/api/` with the new route + Zod schemas. The generated client's `getObservabilityEvents` (or equivalent) is what `useEvents` wraps.

If codegen doesn't pick up raw Nest routes automatically (unknown at time of spec), **fallback**: hand-write a thin typed axios wrapper under `frontend/src/features/jobs-events/api/events.ts`, typed against the DTO Zod schemas re-exported from the backend. Document decision in the PR body.

### 4.2 Fixtures
`frontend/src/__fixtures__/events.ts` — ports the `events` array from `Jobs and Event System/src/data.js` (**60 events** total in the prototype; adequate for the "renders 50+" AC). Adapted to the `EventView` shape:
- `emitted_at: Date` → `occurredAt: ISO string`
- `pool_entered` → `pool`
- `corr_id` → **`rootRunId`** (the prototype used the UX label "corr"; the primitive is `rootRunId` — parent §3). Generate a stable UUID per distinct `corr_id` in the source via a deterministic mapping table so re-runs produce identical values.
- `tenant` + `scope` → synthesise into `tenantId`/`aggregateId` (`tenant` → `tenantId`, `scope` → `aggregateId`)
- `body` → `payload`
- invent `aggregateType` from event type (`stripe.webhook` → `integration`, `invoice.*` → `invoice`, etc. — a small map is fine)
- drop `handlers_triggered`, `jobs_enqueued`, `parent_event` (those belong to A3's correlation stitching)

**Constant-sharing pattern (picked to avoid cross-boundary tsconfig issues):** `scripts/seed-observability.ts` owns the canonical literal. `frontend/src/__fixtures__/seeded.ts` **redeclares the literal with a pinned comment** linking to the seed file:
```ts
// KEEP IN SYNC with scripts/seed-observability.ts:SEEDED_ROOT_RUN_ID
export const SEEDED_ROOT_RUN_ID = "7f8e9d2a-1111-2222-3333-444455556666";
```
No cross-`tsconfig` import. If the two drift, the A2 controller e2e test (which hits the real endpoint using the backend literal) + the frontend Playwright test (which visits `/?corr=${SEEDED_ROOT_RUN_ID}` using the frontend literal) will both fail loudly — drift is detectable at CI time, not silent.

Use `SEEDED_ROOT_RUN_ID` as the `rootRunId` for ≥3 fixture events so the fixture renders a non-trivial correlation.

**Export:**
```ts
export const FOCUS_EVENT_ID: string;            // UUID of a specific event for `?focus=` browser-gate probe
export const eventsFixture: EventView[];        // 60 rows
export const eventsFixtureResponse: EventsListResponse;  // { items: eventsFixture, nextCursor: null, generatedAt: <ISO> }
```
All types from generated (or hand-written) schemas — zero `any`, zero drift.

### 4.3 Feature hook
`frontend/src/features/jobs-events/hooks/useEvents.ts`:

```ts
type UseEventsArgs = {
  rootRunId?: string;
  poolId?: string;
  direction?: 'inbound' | 'change' | 'outbound';
  since?: string;         // ISO
  limit?: number;
};

export function useEvents(args: UseEventsArgs = {}) {
  return useQuery({
    queryKey: ['observability', 'events', args],
    queryFn: () => api.getObservabilityEvents(args),   // generated client
    refetchInterval: 3000,
    refetchIntervalInBackground: false,
    staleTime: 1500,
  });
}
```

Key shape: `['observability', 'events', { ...args }]` — stable on deep-equal via TanStack Query's default.

### 4.4 Molecules (scope for A2)
- `SearchInput.tsx` — controlled input. Behavior: detects UUID format (regex `/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i`). Emits `{ raw: string, parsed: { kind: 'uuid' | 'text', value: string } }`. **A2 only uses the `text` branch for free-text filter on the Events page.** The UUID branch routes to `?corr=<uuid>` (owned by A3's topbar integration).
- `TimeRangePicker.tsx` — presets: `last_1h` (default), `last_24h`, `custom` (two datetime-local inputs). Emits `{ sinceISO: string }`. Stored in URL.
- `PoolLegend.tsx` — renders the 7-pool legend, each chip is a toggle. Controlled; emits `{ selectedPoolId: string | null }`.

### 4.5 Organism: `EventsTable`
`frontend/src/organisms/EventsTable.tsx`:

**Wraps pkg `Table` primitive (from `@pattern-stack/frontend-patterns` atoms), NOT `EnhancedDataTemplate`.** Per parent §3 non-negotiable: organisms own the data rendering primitive; the page mounts `EnhancedDataTemplate` once. This prevents double-template nesting.

Columns:
| Column | Source | Render |
|---|---|---|
| timestamp | `occurredAt` | `<Timestamp>` atom (relative ago + absolute on hover) |
| pool | `pool` | `<PoolChip>` atom |
| type | `type` | monospace text |
| scope | `aggregateType/aggregateId` | `<IdTag>` |
| correlation | `rootRunId` | `<CorrelationId rootRunId={...} onOpen={...}>` (clickable → emits `onSelectCorrelation(rootRunId)`; A3 wires the drawer side, A2 just emits the URL update via the callback) |
| status | `status` | small badge (pending/processed/failed) |
| source | `source` from metadata | `↓ inbound` / `↑ emitted` |

Props: `{ items: EventView[]; focusId?: string; loading?: boolean; error?: Error | null; onSelectCorrelation?: (rootRunId: string) => void }`.

**Row-level `data-testid`:** each row carries `data-testid="events-row"` and `data-event-id={item.id}` so Playwright can target `[data-testid="events-row"][data-event-id="<id>"]`.

**Focus behavior:** if `focusId` is set, component scrolls to the matching row via `scrollIntoView({ block: 'center' })` on mount + highlights with a left-border accent for 2s (CSS transition, no timer-based cleanup — use CSS animation).

States:
- **Loading:** skeleton rows (pkg `<Skeleton>`) × 10
- **Error:** pkg error block with retry button (calls `refetch`)
- **Empty:** centred callout "No events in the selected range — expand the time window or clear filters."

### 4.6 Page: `EventsPage`
`frontend/src/pages/EventsPage.tsx`:

**Mounts `EnhancedDataTemplate` from the pkg at page level.** The template wraps the `<EventsTable>` organism (organism uses `Table` primitive directly, no template nesting — see §4.5 + parent §3 non-negotiable). Header: title "Events", live indicator via `<LiveIndicator>` atom (wired to `isFetching`).

URL-state (via `useSearchParams`):
- `pool` → `poolId` filter
- `direction` → direction filter
- `since` → time window (`last_1h` | `last_24h` | ISO string for custom)
- `q` → free-text filter (client-side: matches `id`, `type`, `aggregateId`, `rootRunId`)
- `focus` → passes to `EventsTable.focusId`
- `corr` → **pass-through** to the root-level `<CorrelationTraceDrawerMount />` (A1 stub, A3 fills); EventsPage does NOT consume it. When present, drawer overlays on top of the events page.

Back/forward preserves state because search params are the source of truth. No local state for filters.

Polling: `useEvents` already refetches every 3s. Header shows "updated Ns ago" via `dataUpdatedAt` from React Query.

### 4.7 Frontend tests
Vitest + RTL (unit — MSW intercepts at the network layer inside Vitest):
- `useEvents.test.ts` — query key shape, `refetchInterval` present, typed args shape (`rootRunId`, not `correlationId`).
- `EventsTable.test.tsx` — renders fixtures, empty state, error state, loading state, focus scroll+highlight (assert class toggles, not timing). `data-testid="events-row"` present per row.
- `EventsPage.test.tsx` — URL params drive `useEvents` args; filter change updates URL; `?focus=<uuid>` scrolls to `[data-event-id="<uuid>"]`.
- `SearchInput.test.tsx` — UUID detection: `7f8e9d2a-1111-2222-3333-444455556666` → kind `uuid`; arbitrary text → kind `text`.

**Playwright e2e** (`frontend/e2e/events.spec.ts`, appended to the A1 harness; uses **real dev server and real backend**, NOT MSW):
- Visits `http://localhost:3500/events`, asserts ≥ 50 rows rendered (seeded by `scripts/seed-observability.ts`).
- `?focus=<FOCUS_EVENT_ID>` scrolls to and highlights the row (assert highlight class present).
- Filter change updates URL, back/forward restores state.

MSW handler in `frontend/src/__fixtures__/msw/observability.ts` returns `eventsFixtureResponse` — **Vitest only**. MSW does NOT intercept requests made by the dev server; browser-gate artifacts are collected against the real `/api/observability/events` endpoint hit through the Vite dev proxy.

## 5. Acceptance checklist (from issue #35)

- [ ] Backend endpoint returns typed results; 7 service integration tests (§3.7) + 1 controller e2e pass.
- [ ] `rootRunId` propagation wired in bridge + job-worker event-emitter call sites; propagation test §3.7 #7 green.
- [ ] Seed script `bun scripts/seed-observability.ts` commits + is idempotent; exports `SEEDED_ROOT_RUN_ID` and 60+ events (≥ 3 carrying the seeded rootRunId).
- [ ] Frontend typechecks, lints, 4 component + 1 hook Vitest tests green.
- [ ] Playwright e2e `events.spec.ts` green (§4.7).
- [ ] `/events` renders ≥ 50 rows from the seeded DB (60 available in fixture-seed).
- [ ] Filters change URL; back/forward preserves state.
- [ ] `/events?focus=${FOCUS_EVENT_ID}` scrolls to + highlights row.
- [ ] Polling refreshes row count when a new event is inserted (validator probe: run `bun scripts/seed-observability.ts --touch` which inserts a single new event matching the default filter; assert the page's row count goes up within ≤ 5s).
- [ ] Browser gate: `/verify http://localhost:3500/events` artifacts attached to PR (Lighthouse a11y ≥ 90, perf ≥ 80, best-practices ≥ 90).

## 6. Builder echo-back contract

Before first file write, builder confirms:
1. Branch name: `feat/a2-events-page` off `main` (post-A1).
2. Commit strategy: one commit per layer (backend service → backend controller+module → codegen regen → fixtures → hook → molecules → organism → page → tests), squashable in PR.
3. Files to create (listed in §3, §4).
4. Files to modify: `src/shared/observability/observability.module.ts`, possibly `frontend/src/app/routes.tsx` (register `/events` route).
5. Does NOT touch A3's turf: `src/shared/observability/correlations.*`, `frontend/src/organisms/CorrelationTraceDrawer.tsx`, `JobsTable.tsx`, `JobsPage.tsx`.

## 7. Validator gate

**Runner (canonical, inherited from A1 §Runner commands — bun only):**
1. Backend: `bun test` (or `just test`) — all new integration tests §3.7 pass.
2. Frontend: `cd frontend && bun run lint && bun run typecheck && bun run test && bun run build`.
3. Seed the DB: `bun scripts/seed-observability.ts` (idempotent).
4. `pts dev`; browse `http://localhost:3500/events`.
5. `/verify http://localhost:3500/events` via playwright MCP — collect: screenshot, a11y snapshot, console excerpt (**0 errors/warnings**), network excerpt (all 2xx), **Lighthouse a11y ≥ 90, perf ≥ 80, best-practices ≥ 90**.
6. Playwright e2e: `cd frontend && bun run e2e -- events.spec.ts` passes.
7. Interactive probe (via chrome-devtools MCP):
   - Change `pool` filter → URL gains `pool=...` → hit back → URL drops `pool`, page restores prior filter state.
   - Paste `?focus=${FOCUS_EVENT_ID}` → `[data-testid="events-row"][data-event-id="${FOCUS_EVENT_ID}"]` scrolls into view + has highlight class.
   - Polling probe: run `bun scripts/seed-observability.ts --touch` in a second terminal; within 5s the page row count increases by 1 (observe via DOM count of `[data-testid="events-row"]`).
8. Post artifacts block to issue #35 + PR body.

## 8. Open items tracked for follow-up

- Promote `rootRunId` to a first-class column on `domain_events` if correlation queries get slow (issue to file, not blocking).
- Server-side free-text search — currently client-side for MVP; revisit if volumes bite.
- SSE/WS replacement for 3s polling — out of scope per parent spec §2.

## 3.8 Seed script (new deliverable in A2)

`scripts/seed-observability.ts` — committed to repo root, run via `bun scripts/seed-observability.ts`.

**Contract:**
- Exports a TS constant `SEEDED_ROOT_RUN_ID: string` (valid UUID, stable across runs — a hardcoded literal like `"7f8e9d2a-1111-2222-3333-444455556666"`).
- Exports `SEEDED_JOB_RUN_IDS: string[]` (2 UUIDs used by the seeded runs).
- Default invocation inserts (idempotent via upsert on deterministic ids):
  - 2 `job_run` rows both with `root_run_id = SEEDED_ROOT_RUN_ID`, distinct `id`, distinct `job_type`, one in `completed` status and one in `running`.
  - 3 `domain_event` rows with `metadata.rootRunId = SEEDED_ROOT_RUN_ID`, distinct `occurredAt` timestamps spanning the last 30 minutes.
  - Plus 57 unrelated events across assorted pools (to give the `/events` table ≥ 60 total rows when combined with the 3 correlated ones — meets the "≥ 50" AC with headroom).
- `--touch` flag inserts ONE additional event — `occurredAt = now`, `pool = null`, `direction = null`, no `rootRunId` — explicitly chosen so the row is **always visible on the default `/events` page with no filters applied** (default view is last-1h, no pool/direction filter). Used by the polling probe in §7.
- Re-runs without `--touch` are no-ops (upsert by id).

**Consumed by:**
- Frontend fixtures (`frontend/src/__fixtures__/events.ts` re-exports `SEEDED_ROOT_RUN_ID`).
- A3 correlation endpoint tests (same rootRunId, same job/event rows).
- A3 browser gate: `/jobs?corr=${SEEDED_ROOT_RUN_ID}` is the headline probe.
- All validators (§7).

Write in TS with Drizzle client; runnable in dev + CI test environments.
