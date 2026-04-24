# A3 — Jobs Page + Correlation Drawer + /api/observability/correlations/:id (Implementation Spec)

- **Status:** Draft (coordinator-data)
- **Date:** 2026-04-23
- **Parent spec:** `specs/2026-04-22-jobs-events-viewer-mvp.md` §5 Stack A3
- **Issue:** #36
- **Branch:** `feat/a3-jobs-correlation`
- **Depends on:** A1 (#34) merged. **Parallel-compatible with A2 (#35)** — no shared files except `observability.module.ts` (additive; PR merge-order handled by whichever lands first, the other rebases).

## 1. Scope

- Backend `GET /api/observability/jobs` — list `job_runs` filtered by pool/status/since. (The generated `frontend/src/generated/collections/job.ts` is a codegen-patterns build-orchestration `Job` entity with fields `repo_url`, `issue_number`, `current_phase` — **wrong entity; NOT used by the viewer**. Parent §4.4 + §10 Q-jobs-collection.)
- Backend `GET /api/observability/correlations/:rootRunId` — stitched timeline: events + job runs sharing a `rootRunId`, ordered by timestamp.
- Frontend `JobsPage` at `/jobs` wired to the new `GET /api/observability/jobs` endpoint.
- `CorrelationTraceDrawer` organism — **fills the `CorrelationTraceDrawerMount.tsx` stub shipped by A1**; does NOT edit `main.tsx` or `routes.tsx`. Driven by `?corr=<uuid>` search param (deep-linkable, route-agnostic).
- Topbar `SearchInput` UUID routing: paste a UUID → `?corr=<uuid>` on current route (opens drawer). No `cor_/evt_/run_` prefix magic — those do not correspond to real id formats (parent §3 correlation-primitive non-negotiable).

Non-goals (A2 / A4 territory): events list endpoint, overview stats, gantt, write actions.

## Runner commands (inherited from A1 §Runner commands)

Same bun-only toolchain as A2. See A1 spec for the full table. **No `pnpm`, no `npm`, no `just` for frontend.**

## 2. Correlation primitive: `rootRunId` (resolved, parent §3)

**Correlation ID = `rootRunId` (UUID).** Confirmed against upstream codegen-patterns (JOB-1, JOB-3, BRIDGE-4). Prototype's `cor_xxx` is UX-only fiction — no backend mapping.

**Where rootRunId lives on each table:**
- `job_runs.root_run_id` — **first-class UUID column, indexed** (see `src/shared/subsystems/jobs/job-orchestration.schema.ts`). SQL: `WHERE root_run_id = $1` — no jsonb extraction needed. The upstream `findByRootRunId(rootRunId)` API in `job-run-service.drizzle-backend.ts` is the existing precedent; A3 may reuse it directly if convenient, otherwise writes the same select inline.
- `domain_events.metadata.rootRunId` — jsonb path `metadata->>'rootRunId'`. **A2 wires this in** by updating bridge + job-worker event-emitter call sites to set `metadata.rootRunId = ctx.run.rootRunId`. A3 depends on A2 merging first (or on inlining that propagation; see merge-order §3.4).

No builder-time grep of the correlation convention is needed — the primitive is defined by the parent spec. If propagation somewhere is missing, that's an A2 follow-up, not an A3 blocker.

## 3. Backend

### 3.1 Location
Two controllers, two services, all under `src/shared/observability/`:
- `jobs.controller.ts` + `jobs.service.ts` — powers `GET /api/observability/jobs`
- `correlations.controller.ts` + `correlations.service.ts` — powers `GET /api/observability/correlations/:rootRunId`

All wired into `observability.module.ts` alongside `StackStatusController` and A2's `ObservabilityEventsController`. Additive only — A2 and A3 do not overlap file contents.

### 3.2 Routes

```
GET /api/observability/jobs
  ?poolId=<string>             (optional)
  ?status=<JobRunStatus>       (optional — pending|running|waiting|completed|failed|timed_out|canceled)
  ?since=<ISO-8601>            (optional; default: now - 1h)
  ?limit=<int>                 (optional; default 100, max 500)
  ?cursor=<ISO-8601>           (optional; keyset on job_runs.created_at desc)
```
Response: `{ items: JobRunView[], nextCursor: string | null, generatedAt: string }`

```
GET /api/observability/correlations/:rootRunId
```

`:rootRunId` is the correlation id — validated as a UUID in the Zod param schema; non-UUID values return 400.

Response:
```ts
{
  rootRunId: string,            // UUID
  events: EventView[],          // same shape as A2 EventView (imported from A2)
  jobs: JobRunView[],           // new DTO, shape in §3.3
  timeline: TimelineItem[],     // merged + ordered, ready for TraceTimeline rendering
  summary: { events: number, jobs: number, completed: number, running: number, failed: number },
  generatedAt: string,
}
```

On unknown rootRunId: returns **200** with empty arrays + zero summary (NOT 404). Rationale: a valid UUID with no data looks the same as a valid UUID that existed an hour ago and fell out of the retention window — both are "no data to show here". The drawer renders an empty-state callout in either case.

If A2 has not yet shipped `EventView`, this spec inlines a local copy; on merge-order the two specs converge on A2's definition (builder handles in the rebase — see §3.4).

### 3.3 Zod DTOs (`src/shared/observability/dto/correlation-view.dto.ts` + `dto/job-run-view.dto.ts`)
```ts
export const JobRunViewSchema = z.object({
  id: z.string().uuid(),
  jobType: z.string(),
  // jobVersion: intentionally omitted — schema column exists (integer NOT NULL) but
  // the viewer doesn't use it; service must NOT `select(*)` and leak it unmapped.
  pool: z.string(),
  status: z.enum(['pending','running','waiting','completed','failed','timed_out','canceled']),
  priority: z.number().int(),
  scopeEntityType: z.string().nullable(),
  scopeEntityId: z.string().nullable(),
  tenantId: z.string().nullable(),
  rootRunId: z.string().uuid(),             // first-class column on job_runs — correlation primitive
  parentRunId: z.string().uuid().nullable(),
  error: z.unknown().nullable(),            // JobRunError jsonb; shape stays opaque to UI
  attempts: z.number().int(),
  triggerSource: z.enum(['manual','schedule','event','parent']),
  triggerRef: z.string().nullable(),
  runAt: z.string(),
  startedAt: z.string().nullable(),
  finishedAt: z.string().nullable(),
  durationMs: z.number().int().nullable(),
  createdAt: z.string(),
});
export type JobRunView = z.infer<typeof JobRunViewSchema>;

export const TimelineItemSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('event'),
    at: z.string(),
    event: EventViewSchema,   // reuses A2
  }),
  z.object({
    kind: z.literal('job'),
    at: z.string(),
    job: JobRunViewSchema,
  }),
]);
export type TimelineItem = z.infer<typeof TimelineItemSchema>;

export const CorrelationResponseSchema = z.object({
  rootRunId: z.string().uuid(),
  events: z.array(EventViewSchema),
  jobs: z.array(JobRunViewSchema),
  timeline: z.array(TimelineItemSchema),
  summary: z.object({
    events: z.number(), jobs: z.number(),
    completed: z.number(), running: z.number(), failed: z.number(),
  }),
  generatedAt: z.string(),
});
```

### 3.4 Service (`correlations.service.ts`)
Two parallel queries, then merge. Jobs query uses the **first-class `root_run_id` column** (no jsonb extraction):

```ts
@Injectable()
export class CorrelationsService {
  constructor(
    @Inject(DRIZZLE) private readonly db: DrizzleDB,
    private readonly events: ObservabilityEventsService,   // from A2
  ) {}

  async getByRootRunId(rootRunId: string): Promise<CorrelationResponse> {
    const [eventRows, jobRows] = await Promise.all([
      this.events.list({ rootRunId, limit: 500 }).then(r => r.items),   // reuse A2, uses metadata->>'rootRunId'
      this.db
        .select({
          id: jobRuns.id, jobType: jobRuns.jobType, pool: jobRuns.pool,
          status: jobRuns.status, priority: jobRuns.priority,
          scopeEntityType: jobRuns.scopeEntityType, scopeEntityId: jobRuns.scopeEntityId,
          tenantId: jobRuns.tenantId,
          rootRunId: jobRuns.rootRunId, parentRunId: jobRuns.parentRunId,
          error: jobRuns.error, attempts: jobRuns.attempts,
          triggerSource: jobRuns.triggerSource, triggerRef: jobRuns.triggerRef,
          runAt: jobRuns.runAt, startedAt: jobRuns.startedAt, finishedAt: jobRuns.finishedAt,
          createdAt: jobRuns.createdAt,
          // NOTE: jobVersion column exists but is intentionally NOT selected — not in the DTO.
        })
        .from(jobRuns)
        .where(eq(jobRuns.rootRunId, rootRunId))          // first-class indexed column
        .orderBy(asc(jobRuns.createdAt))
        .limit(500),
    ]);

    const jobs: JobRunView[] = jobRows.map((r) => ({
      id: r.id, jobType: r.jobType, pool: r.pool, status: r.status,
      priority: r.priority,
      scopeEntityType: r.scopeEntityType, scopeEntityId: r.scopeEntityId,
      tenantId: r.tenantId,
      rootRunId: r.rootRunId, parentRunId: r.parentRunId,
      error: r.error, attempts: r.attempts,
      triggerSource: r.triggerSource, triggerRef: r.triggerRef,
      runAt: r.runAt.toISOString(),
      startedAt: r.startedAt?.toISOString() ?? null,
      finishedAt: r.finishedAt?.toISOString() ?? null,
      durationMs: r.startedAt && r.finishedAt
        ? r.finishedAt.getTime() - r.startedAt.getTime() : null,
      createdAt: r.createdAt.toISOString(),
    }));

    const timeline: TimelineItem[] = [
      ...eventRows.map((e): TimelineItem => ({ kind: 'event', at: e.occurredAt, event: e })),
      ...jobs.map((j): TimelineItem => ({ kind: 'job', at: j.createdAt, job: j })),
    ].sort((a, b) => a.at.localeCompare(b.at));

    const summary = {
      events: eventRows.length,
      jobs: jobs.length,
      completed: jobs.filter(j => j.status === 'completed').length,
      running: jobs.filter(j => j.status === 'running').length,
      failed: jobs.filter(j => j.status === 'failed' || j.status === 'timed_out').length,
    };

    return { rootRunId, events: eventRows, jobs, timeline, summary,
             generatedAt: new Date().toISOString() };
  }
}
```

**Merge-order:** if A3 ships before A2, A3 inlines a direct `domain_events` query using `sql\`${domainEvents.metadata}->>'rootRunId' = ${rootRunId}\`` (same SQL A2 would write), and refactors to import `ObservabilityEventsService` on A2 merge. PR body documents which path was taken. If A2 ships first, A2 exports `ObservabilityEventsService` from `observability.module.ts` (§3.6 of A2) and A3 imports it via constructor DI as shown above.

**Combined timeline cap:** events + jobs can each reach 500, total 1000 timeline items. Keep the sort in-memory; if correlations grow beyond that in practice, file a follow-up to cap the combined total or paginate the stitched result.

### 3.5 Controllers

```ts
@Controller('api/observability/correlations')
export class CorrelationsController {
  constructor(private readonly service: CorrelationsService) {}

  @Get(':rootRunId')
  async getByRootRunId(
    @Param('rootRunId', new ZodValidationPipe(z.string().uuid())) rootRunId: string,
  ): Promise<CorrelationResponse> {
    return this.service.getByRootRunId(rootRunId);
  }
}

@Controller('api/observability')
export class ObservabilityJobsController {
  constructor(private readonly service: ObservabilityJobsService) {}

  @Get('jobs')
  async list(@Query(new ZodValidationPipe(JobsListQuerySchema)) q: JobsListQuery)
    : Promise<JobsListResponse> {
    return this.service.list(q);
  }
}
```

`ObservabilityJobsService` mirrors A2's `ObservabilityEventsService` in shape: selects from `job_runs` with the same keyset-by-`createdAt desc` pagination. Full implementation mirrors A2 §3.4 — no novel logic beyond swapping the table and projected columns.

**Jobs list DTO (add to `dto/job-run-view.dto.ts`):**
```ts
export const JobsListQuerySchema = z.object({
  poolId: z.string().optional(),
  status: z.enum(['pending','running','waiting','completed','failed','timed_out','canceled']).optional(),
  since: z.string().datetime().optional(),
  cursor: z.string().datetime().optional(),
  limit: z.coerce.number().int().min(1).max(500).default(100),
});
export const JobsListResponseSchema = z.object({
  items: z.array(JobRunViewSchema),
  nextCursor: z.string().nullable(),
  generatedAt: z.string(),
});
```

**Backend global prefix verified** (same as A2 §3.1): `src/main.ts` does not call `setGlobalPrefix`, so the decorator prefix `api/observability` resolves literally.

### 3.6 Wiring
Extend `observability.module.ts` additively with:
- Providers: `CorrelationsService`, `ObservabilityJobsService`
- Controllers: `CorrelationsController`, `ObservabilityJobsController`
- Exports: `CorrelationsService`, `ObservabilityJobsService`

A2 and A3 both edit `observability.module.ts`. Whichever merges second rebases. Because each adds a disjoint set of providers/controllers, the rebase is a mechanical diff — both entries end up present.

### 3.7 Backend tests
`src/shared/observability/__tests__/correlations.service.test.ts` — integration (real Postgres via TestContainers):
1. Unknown UUID (well-formed but absent) → empty arrays + zero summary, HTTP 200 (not 404). Malformed non-UUID → 400 via Zod pipe.
2. Seeded event with `metadata.rootRunId = $UUID` + two `job_run`s with `root_run_id = $UUID` → response contains both, timeline merges chronologically.
3. Events ordered before a later job on same rootRunId → timeline respects `at` ordering.
4. Summary counts `completed`/`running`/`failed` (+ `timed_out` rolls into failed).
5. Jobs on a *different* rootRunId are excluded.
6. Against the committed seed script output (`bun scripts/seed-observability.ts`), `getByRootRunId(SEEDED_ROOT_RUN_ID)` returns the expected 2 jobs + 3 events + correct summary.

`src/shared/observability/__tests__/jobs.service.test.ts` — integration:
1. Empty DB → `items: []`, `nextCursor: null`.
2. Seeded 3 runs in `pool=interactive`, 2 in `pool=batch` → `poolId=interactive` filter returns 3; unknown poolId returns empty list.
3. Status filter returns only matching rows.
4. `since` cutoff excludes older runs.
5. `limit + cursor` keyset pagination (mirrors A2 §3.7 #5 with `createdAt desc`).

Controller smoke: `correlations.controller.e2e-spec.ts` one happy-path `GET /api/observability/correlations/${SEEDED_ROOT_RUN_ID}` → 200 + `CorrelationResponseSchema.parse`. `jobs.controller.e2e-spec.ts` one happy-path `GET /api/observability/jobs` → 200 + `JobsListResponseSchema.parse`.

## 4. Frontend

### 4.1 Codegen regen
Same story as A2 §4.1. After controller lands, regen `frontend/src/generated/api/`. The generated `getObservabilityCorrelationsById(id)` is what `useCorrelation` wraps.

### 4.2 Fixtures
`frontend/src/__fixtures__/correlations.ts` — builds a `CorrelationResponse` using `SEEDED_ROOT_RUN_ID` (imported from `__fixtures__/seeded.ts` — shared seed constant owned by A2's seed script). Imports events fixtures from A2 (`frontend/src/__fixtures__/events.ts`) — filter to rows whose `rootRunId === SEEDED_ROOT_RUN_ID`. Do NOT duplicate event data.

`frontend/src/__fixtures__/jobs.ts` — ports the prototype `jobs` array from `Jobs and Event System/src/data.js` to `JobRunView` shape. Field mapping:
- `corr_id` → `rootRunId` (map via the same stable-UUID table A2 uses for events; ensure jobs sharing a prototype `corr_id` share the generated UUID)
- `handler` → `jobType`
- `enqueued_at` → `createdAt` + `runAt` (same value is fine for fixtures)
- `started_at` → `startedAt`
- `completed_at` → `finishedAt`
- `duration_ms` → `durationMs`
- `attempt` → `attempts`
- invent `priority: 0`, `parentRunId: null` (no parent tree in fixtures). `rootRunId` comes from the mapping; do not use `id` as rootRunId — that breaks the correlation chain.

Export a constant `FOCUS_RUN_ID: string` (UUID of one specific job for `?focus=` probes).

### 4.3 Feature hooks

**`useJobs` — wraps the NEW backend endpoint, NOT the generated collection.**

The `frontend/src/generated/collections/job.ts` is the codegen-patterns build-orchestration `Job` entity (fields: `repo_url`, `issue_number`, `current_phase`, `state`). It is not our `job_run`. Using it is a dead end; A3 adds `GET /api/observability/jobs` (§3.5) specifically for the viewer.

`frontend/src/features/jobs-events/hooks/useJobs.ts`:

```ts
type UseJobsArgs = {
  poolId?: string;
  status?: JobRunView['status'];
  since?: string;
  limit?: number;
};

export function useJobs(args: UseJobsArgs = {}) {
  return useQuery({
    queryKey: ['observability', 'jobs', args],
    queryFn: () => api.getObservabilityJobs(args),     // generated client from /api/observability/jobs
    refetchInterval: 3000,
    refetchIntervalInBackground: false,
    staleTime: 1500,
  });
}
```

`frontend/src/features/jobs-events/hooks/useCorrelation.ts`:
```ts
export function useCorrelation(rootRunId: string | null) {
  return useQuery({
    queryKey: ['observability', 'correlations', rootRunId],
    queryFn: () => api.getObservabilityCorrelationsByRootRunId(rootRunId!),
    enabled: !!rootRunId,
    refetchInterval: 3000,
    staleTime: 1500,
  });
}
```

### 4.4 Molecules (scope for A3)
- `TraceRow.tsx` — one row in the correlation timeline. Props `{ item: TimelineItem; onOpen?: () => void; indent?: 0 | 1 }`. Renders icon (event vs job), timestamp, pool chip, title, subtitle, duration (for jobs), error line. **Root element carries `data-testid="trace-row"` and `data-kind={item.kind}` and `data-item-id` (the event or job UUID).** Stable Playwright selectors: `[data-testid="trace-row"][data-kind="event"]` etc.
- Topbar `SearchInput` UUID routing — A3 wires the `uuid` branch (introduced by A2's `SearchInput`). When a UUID is entered:
  - Set `?corr=<uuid>` on the current route (no navigation) → drawer opens via `CorrelationTraceDrawerMount`.
  - The UUID is treated as a `rootRunId`. If it happens to match nothing, the drawer shows the empty state (§4.6 "Empty").
  - **No prefix magic.** `cor_xxx` / `evt_xxx` / `run_xxx` are not real id formats. Event/run focus is done by clicking a row, not by the topbar.

### 4.5 Organism: `JobsTable`
Mirrors `EventsTable` structurally. **Wraps pkg `Table` primitive, NOT `EnhancedDataTemplate`** (same rule as A2 §4.5, per parent §3 non-negotiable — organism owns the table, page owns the template). Columns:
| Column | Source | Render |
|---|---|---|
| timestamp | `createdAt` | `<Timestamp>` |
| status | `status` | badge with status color |
| pool | `pool` | `<PoolChip>` |
| handler | `jobType` | monospace |
| scope | `scopeEntityType/scopeEntityId` | `<IdTag>` |
| correlation | `rootRunId` | `<CorrelationId rootRunId={...}>` click → opens drawer (`?corr=<uuid>`) |
| duration | `durationMs` | `<Duration>` (or `···` if running, `—` if pending) |
| attempts | `attempts` | plain number |

Props: `{ items: JobRunView[]; focusId?: string; loading?: boolean; error?: Error | null; onSelectCorrelation?: (rootRunId: string) => void }`. Focus behavior identical to `EventsTable`. Each row: `data-testid="jobs-row"` and `data-run-id={item.id}`.

Empty state: "No jobs match the current filters."

### 4.6 Organism: `CorrelationTraceDrawer` (replaces A1's stub)

**A3 replaces the contents of `frontend/src/organisms/CorrelationTraceDrawerMount.tsx` (A1 shipped it as a null stub). A3 does NOT edit `main.tsx`, `routes.tsx`, or create any new mount points** — the stub is already globally rendered by A1's `routes.tsx`.

Reads `?corr=` from the URL on every render via `useSearchParams`; when non-empty, opens as an overlay using the pkg `Sheet` primitive (right-side). When empty, renders null.

**UUID validation:** if `?corr=<value>` is not a valid UUID, treat as null (render null). Prevents a malformed param from firing an invalid API request.

Close paths: Esc, backdrop click, explicit close button (`data-testid="drawer-close"`). Each one calls `setSearchParams(prev => { prev.delete('corr'); return prev; })` — URL is the source of truth, component is stateless about open/close.

Contents:
- Header: "correlation trace", rootRunId (monospace, truncated with hover-copy), summary pills (events count, jobs count, completed/running/failed). **Heading element carries BOTH `id="drawer-title"` (consumed by `aria-labelledby`) AND `data-testid="drawer-title"` (consumed by Playwright).** Two different attributes on the same element.
- Body: scrollable `TraceTimeline` (rendered via `<TraceRow>` list from `data.timeline`). Click a row → close drawer (clear `?corr`) + navigate to source (`/events?focus=<event_uuid>` or `/jobs?focus=<run_uuid>`).
- Loading: skeleton rows inside the drawer.
- Error: inline error block with retry.
- Empty (valid rootRunId, no rows): "No events or jobs found for this correlation." + copy-id button.

**A11y:** `role="dialog"`, `aria-labelledby` pointing at the drawer title, `aria-modal="true"`, focus trap (pkg `Sheet` handles; if not — verify during build and document gap in PR body).

### 4.7 Page: `JobsPage`
`frontend/src/pages/JobsPage.tsx`.

**Mounts `EnhancedDataTemplate` at page level** (same rule as A2 `EventsPage`), containing `<JobsTable>` organism.

URL-state:
- `pool` → filter
- `status` → filter
- `since` → time window
- `q` → client-side free text on `jobType`, `id`, `scopeEntityId`, `rootRunId`
- `focus` → row highlight (matches `[data-testid="jobs-row"][data-run-id="<uuid>"]`)
- `corr` → *not consumed here*, just passes through (drawer mounted at app root picks it up)

Header: title "Jobs", live indicator via `<LiveIndicator>`.

Polling: via `useJobs` (3s interval).

### 4.8 Frontend tests
Vitest + RTL:
- `useCorrelation.test.ts` — enabled only with valid UUID; query key shape.
- `useJobs.test.ts` — query key shape, `refetchInterval` present.
- `JobsTable.test.tsx` — renders fixtures, empty, error, focus highlight; `data-testid="jobs-row"` present.
- `JobsPage.test.tsx` — URL params drive filter; `?focus=<uuid>` highlights correct row.
- `CorrelationTraceDrawer.test.tsx` — `?corr=<valid-uuid>` opens; `?corr=not-a-uuid` renders null (no API call); Esc closes and clears param; click row navigates with focus; empty state; loading state; error state. `[data-testid="drawer-close"]` click closes.
- `SearchInput.test.tsx` (extended from A2) — UUID input routes to `?corr=<uuid>`; non-UUID text falls through to text-mode.

MSW handler in `__fixtures__/msw/observability.ts` extended with `getObservabilityCorrelationsByRootRunId` and `getObservabilityJobs`.

**Playwright e2e** (`frontend/e2e/jobs-correlation.spec.ts`, appended to A1's harness — **A1 ships the harness so this is always available**, not conditional):
- Visit `/jobs?corr=${SEEDED_ROOT_RUN_ID}` → drawer opens (assert `[data-testid="drawer-title"]` visible, contains the UUID). Press Esc → URL has no `corr` → drawer gone.
- Visit `/events`; paste `SEEDED_ROOT_RUN_ID` into topbar search → URL gains `?corr=${SEEDED_ROOT_RUN_ID}`, path stays `/events`, drawer overlays.
- Open drawer → click first `[data-testid="trace-row"][data-kind="event"]` → URL becomes `/events?focus=<event_uuid>` and drawer closes.
- `[data-testid="drawer-close"]` click clears `?corr`.

## 5. Acceptance checklist (from issue #36)

- [ ] Backend: `GET /api/observability/jobs` + 5 service tests + 1 controller e2e green.
- [ ] Backend: `GET /api/observability/correlations/:rootRunId` + 6 service tests (§3.7) + 1 controller e2e green.
- [ ] Seed script from A2 (`SEEDED_ROOT_RUN_ID`) inserts the expected chain; `getByRootRunId(SEEDED_ROOT_RUN_ID)` returns 2 jobs + 3 events.
- [ ] Frontend typechecks, lints, Vitest suite green (§4.8).
- [ ] Playwright e2e `jobs-correlation.spec.ts` green.
- [ ] `/jobs` renders job runs with status + pool + duration.
- [ ] `/jobs?corr=${SEEDED_ROOT_RUN_ID}` opens drawer on page load.
- [ ] Paste a UUID in topbar → drawer opens via URL update (no navigation).
- [ ] Esc / backdrop / close button clears `?corr`.
- [ ] Click trace row → navigates to `/events?focus=<uuid>` or `/jobs?focus=<uuid>`.
- [ ] Browser gate: `/verify http://localhost:3500/jobs?corr=${SEEDED_ROOT_RUN_ID}` artifacts attached (Lighthouse a11y ≥ 90, perf ≥ 80, best-practices ≥ 90).

## 6. Builder echo-back contract

Before first file write:
1. Branch: `feat/a3-jobs-correlation` off `main`.
2. Commit strategy: layer-wise same as A2.
3. Correlation primitive is `rootRunId` (parent §3, spec §2) — no grep-for-convention needed.
4. Generated job collection is NOT used (§4.3 — wrong entity). Backend `GET /api/observability/jobs` is the source.
5. Merge-order guard: if A2 has landed, use its `ObservabilityEventsService` + `EventView`. If not, inline A2's events query here (SQL: `metadata->>'rootRunId' = $1`) and rebase on A2 merge. State which path is taken in PR body.
6. **A3 file ownership:** creates `jobs.{controller,service}.ts`, `correlations.{controller,service}.ts`, DTO files under `dto/`, fills `CorrelationTraceDrawerMount.tsx` (A1 stub), creates `JobsTable.tsx`, `JobsPage.tsx`, `TraceRow.tsx`, hooks + fixtures + tests + e2e spec. Modifies `observability.module.ts` (additive). Does NOT edit: `main.tsx`, `routes.tsx`, A2-owned files (`EventsTable.tsx`, `EventsPage.tsx`, `useEvents.ts`, A2 event fixtures except to import them).

## 7. Validator gate

**Runner (canonical, inherited from A1 §Runner commands — bun only):**
1. Backend: `bun test` (or `just test`) — all new integration + e2e tests §3.7 pass.
2. Frontend: `cd frontend && bun run lint && bun run typecheck && bun run test && bun run build`.
3. Seed: `bun scripts/seed-observability.ts` (must have run at least once; idempotent).
4. `pts dev`; browse `http://localhost:3500/jobs?corr=${SEEDED_ROOT_RUN_ID}`.
5. `/verify` artifacts: screenshot (drawer open showing seeded trace), a11y snapshot of drawer (assert `role=dialog`, `aria-modal="true"`, and `aria-labelledby` attribute value equals the `id` attribute of the `[data-testid="drawer-title"]` element — i.e., both resolve to `"drawer-title"`), console (**0 errors/warnings**), network (all 2xx), **Lighthouse a11y ≥ 90, perf ≥ 80, best-practices ≥ 90**.
6. Playwright e2e: `cd frontend && bun run e2e -- jobs-correlation.spec.ts` passes.
7. Interactive probes via chrome-devtools MCP:
   - Navigate to `/events`; paste `${SEEDED_ROOT_RUN_ID}` into topbar search → URL gains `?corr=${SEEDED_ROOT_RUN_ID}` → drawer opens, route stays `/events`.
   - Press Esc → URL loses `?corr=` → drawer unmounts.
   - Open drawer → click first `[data-testid="trace-row"][data-kind="event"]` → navigates to `/events?focus=<uuid>` + drawer closes.
   - Click `[data-testid="drawer-close"]` → URL loses `?corr=`, drawer unmounts.
8. Post artifacts to issue #36 + PR body.

## 8. Follow-ups (non-blocking)

- Promote `rootRunId` to first-class column on `domain_events` (it's already first-class on `job_runs`) if timeline queries get slow.
- Server-side filtering for `/jobs` once volumes demand it (current: filters are server-side via query params, free-text `q` is client-side).
- Job-step expansion inside the drawer (each `job_run` → list of `job_step` rows) — prototype does not show these; punt to post-MVP.
- SSE replacement for 3s polling on the drawer.
- Combined timeline pagination if a single rootRunId accumulates > 1000 items.
