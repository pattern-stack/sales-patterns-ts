# Design Vocabulary Phase 3 — Jobs Page Refactor

**Issue:** [pattern-stack/sales-patterns-ts#47](https://github.com/pattern-stack/sales-patterns-ts/issues/47)
**Parent spec:** `specs/2026-04-24-design-vocabulary.md`
**Phase 2 contracts:** `specs/2026-04-25-design-vocabulary-phase-2-contracts.md`
**Status:** Ready for implementer
**Last Updated:** 2026-04-25

---

## Overview

Refactor `JobsTable` to use the Phase 1 design vocabulary atoms throughout, mirroring the Phase 2 Events page treatment. No backend changes, no new atoms, no new routes. After this issue every rendered primitive in the Jobs surface traces to a named atom — and `IdTag` + `CorrelationId` are deleted entirely, their last consumer removed.

## Architecture

```
JobsPage
  ├── TimeRangePicker          (no change)
  ├── SearchInput              (no change)
  ├── PoolLegend               (no change — Chip swap already done in Phase 2)
  └── JobsTable
        └── per item: <Row onClick selected>
              ├── Timestamp    (existing atom — keep, swap createdAt)
              ├── StatusBadge  (replaces <Badge variant={STATUS_VARIANT[…]}>)
              ├── PoolChip | EmptyCell  (add EmptyCell for non-pool pool strings)
              ├── ID copyable  (Handler column — replaces font-mono TableCell)
              ├── ID copyable={false} | EmptyCell  (Scope column — replaces IdTag)
              ├── ID prefix="corr" onClick | EmptyCell  (Correlation — replaces CorrelationId)
              ├── Duration | EmptyCell  (keep Duration atom; EmptyCell for null non-running)
              └── [Attempts — narrow: hidden]  font-mono text-xs span (keep as-is)

CorrelationTraceDrawerMount  (no changes — refactored in Phase 2/D)
```

## 1. Migration Table

| File | Current shape | Target shape |
|------|---------------|--------------|
| `frontend/src/organisms/JobsTable.tsx` | Imports `Badge`, `CorrelationId`, `IdTag`, `Table`, `TableBody`, `TableCell`, `TableHead`, `TableHeader`, `TableRow`; `STATUS_VARIANT` map; local `POOL_IDS_SET` + `isPoolId`; `<span>` dashes for empty cells; `focusedRef` typed as `HTMLTableRowElement` | Import `Row`, `ID`, `StatusBadge`, `EmptyCell`, `POOL_IDS`; remove `Badge`, `CorrelationId`, `IdTag`, `Table*`; remove `STATUS_VARIANT`; derive `isPoolId` from `POOL_IDS`; CSS grid; `focusedRef` typed as `HTMLDivElement` |
| `frontend/src/atoms/IdTag.tsx` | `@deprecated` JSDoc (added in Phase 2) | **DELETE** |
| `frontend/src/atoms/CorrelationId.tsx` | `@deprecated` JSDoc (added in Phase 2) | **DELETE** |
| `frontend/src/atoms/index.ts` | Exports `IdTag`, `CorrelationId` | Remove both export lines |
| `frontend/src/pages/JobsPage.tsx` | No atom imports | Pass `narrow={!!params.get("corr")}` to `JobsTable` |
| `frontend/src/molecules/PoolLegend.tsx` | Phase 2 already replaced ad-hoc button with `<Chip>` | No change |
| `frontend/src/molecules/SearchInput.tsx` | Phase 2 aligned (TODO comment added) | No change |
| `frontend/src/molecules/TimeRangePicker.tsx` | Unchanged through Phase 2 | No change |

## 2. JobsTable Rewrite Contract

### Props interface

```typescript
export interface JobsTableProps {
  items: JobRunView[];
  focusId?: string;
  loading?: boolean;
  error?: Error | null;
  onSelectCorrelation?: (rootRunId: string) => void;
  onRetry?: () => void;
  /** Narrow mode — drop Attempts column when correlation drawer is open */
  narrow?: boolean;
}
```

`narrow` defaults to `false`. `JobsPage` passes `narrow={!!params.get("corr")}` — i.e. truthy whenever the drawer is open, to recover horizontal space.

### Column layout

Two grid templates (mirroring EventsTable's `GRID_FULL` / `GRID_NARROW` pattern):

```
GRID_FULL:   120px 90px 110px 1fr 130px 140px 70px 50px
GRID_NARROW: 110px 80px 90px  1fr 110px 130px 60px
```

Columns left to right — full: When · Status · Pool · Handler · Scope · Correlation · Duration · Attempts. Narrow drops **Attempts** (rightmost, lowest signal when drawer is open).

`Handler` is `1fr` — job type strings are long (e.g. `crm.opportunity.sync`). Apply `min-w-0` on its wrapper div.

### Row shell

```typescript
<div
  key={item.id}
  ref={focused ? focusedRef : null}
  data-testid="jobs-row"
  data-run-id={item.id}
>
  <Row
    onClick={() => onSelectCorrelation?.(item.rootRunId)}
    selected={focused}
  >
    <div
      style={{
        display: "grid",
        gridTemplateColumns: grid,
        alignItems: "center",
        width: "100%",
        gap: "var(--row-pad-x)",
      }}
    >
      {/* cells — see below */}
    </div>
  </Row>
</div>
```

`focusedRef` is typed `useRef<HTMLDivElement | null>(null)`. Scroll-into-view `useEffect` pattern identical to `EventsTable` — keep as-is, just update the ref type.

### Cell contracts per column

**When**
```typescript
<Timestamp value={item.createdAt} format="both" />
```

**Status**
```typescript
<StatusBadge status={item.status} />
// remove STATUS_VARIANT constant; StatusBadge owns the variant map
// JobRunStatus values ("pending" | "running" | "waiting" | "completed" |
//   "failed" | "timed_out" | "canceled") are a subset of StatusVariant — no mapping needed
```

**Pool**
```typescript
isPoolId(item.pool)
  ? <PoolChip pool={item.pool} size="sm" />
  : <EmptyCell />
// import { POOL_IDS } from "../atoms/pool-tokens"
// const POOL_IDS_SET = new Set<string>(POOL_IDS)
// function isPoolId(v: string): v is PoolId { return POOL_IDS_SET.has(v) }
```

**Handler** (was `jobType` in `TableCell className="font-mono text-xs"`)
```typescript
<div className="min-w-0">
  <ID value={item.jobType} copyable={true} />
</div>
```

**Scope** (replaces `IdTag`)
```typescript
item.scopeEntityType && item.scopeEntityId
  ? <ID value={`${item.scopeEntityType}_${item.scopeEntityId}`} copyable={false} />
  : <EmptyCell />
```

**Correlation** (replaces `CorrelationId`)
```typescript
<ID
  value={item.rootRunId}
  prefix="corr"
  truncate={8}
  copyable={true}
  onClick={() => onSelectCorrelation?.(item.rootRunId)}
/>
// rootRunId is always present on JobRunView (non-nullable uuid) — no EmptyCell needed
```

**Duration**
```typescript
item.durationMs !== null
  ? <Duration ms={item.durationMs} />
  : item.status === "running"
    ? <span className="font-mono text-xs text-muted-foreground">···</span>
    : <EmptyCell />
// FLAG: verify whether EmptyCell accepts a label prop; if so use <EmptyCell label="···" />
```

**Attempts** (hidden in narrow mode)
```typescript
{!narrow && (
  <div className="font-mono text-xs text-muted-foreground">
    {item.attempts}
  </div>
)}
```
Plain integer — no atom wrapping warranted.

### Imports delta

Remove: `Badge`, `CorrelationId`, `IdTag`, `Table`, `TableBody`, `TableCell`, `TableHead`, `TableHeader`, `TableRow`, `cn`.

Add: `Row`, `ID`, `StatusBadge`, `EmptyCell`, `POOL_IDS`.

Keep: `PoolChip`, `Timestamp`, `Duration`, `Skeleton`.

## 3. PoolLegend / SearchInput / TimeRangePicker

All three are shared with the Events page. Phase 2 already applied all needed changes. **No changes required in Phase 3.** Confirm by searching for `IdTag` or `CorrelationId` in these files — expect zero hits.

## 4. Old Atom Retirement

Phase 2 added `@deprecated` JSDoc to both. Phase 3 confirms zero remaining imports and deletes.

### Pre-delete verification checklist

Before deleting, search the entire `frontend/src/` tree for:
- `import.*IdTag` — expect: zero results after `JobsTable` is rewritten
- `import.*CorrelationId` — expect: zero results after `JobsTable` is rewritten

### Delete sequence

1. Rewrite `JobsTable` to remove `IdTag` + `CorrelationId` imports (step 1 of implementation)
2. Confirm zero remaining import sites (grep)
3. Delete `frontend/src/atoms/IdTag.tsx`
4. Delete `frontend/src/atoms/CorrelationId.tsx`
5. Remove from `frontend/src/atoms/index.ts`:
   - `export { IdTag } from "./IdTag";`
   - `export type { IdTagProps } from "./IdTag";`
   - `export { CorrelationId } from "./CorrelationId";`
   - `export type { CorrelationIdProps } from "./CorrelationId";`
6. Run `tsc -b --noEmit` — must pass before proceeding

## 5. Visual Contract

Identical to Phase 2 plus Jobs-specific rules:

- **Hover row**: `Row` applies `hsl(var(--hover-bg))` on hover. No `hover:bg-muted` in `JobsTable`.
- **Selected / focused row**: `Row selected={true}` applies `hsl(var(--row-selected-bg))` + `2px solid hsl(var(--primary))` left border.
- **Pool chip**: `<PoolChip pool={x} size="sm" />` — same atom instance as Events page and PoolLegend. Visual parity guaranteed.
- **Status badge**: `StatusBadge` owns color. `timed_out` renders with hatched chip. `completed` renders with semantic green, not the old shadcn `"default"` blue. No `STATUS_VARIANT` constant.
- **Scope EmptyCell**: when `scopeEntityType` or `scopeEntityId` is null, show `<EmptyCell />` (en-dash rendered by atom). No raw `<span>—</span>`.
- **Duration in-progress**: `item.status === "running" && item.durationMs === null` shows `···`.
- **Narrow mode**: Attempts column hidden when `narrow={true}`. Header row hides the Attempts label accordingly.
- **Console clean**: no unmatched `aria-label`, no missing `key`, no hydration warnings. Verify under both chalky-primary and chalkboard themes.

## 6. Acceptance Criteria

- [ ] `cd frontend && node_modules/.bin/tsc -b --noEmit` passes
- [ ] Biome lint clean, no `biome-ignore` suppressions added
- [ ] `/jobs` returns HTTP 200
- [ ] Browser console empty under chalky-primary theme
- [ ] Browser console empty under chalkboard theme
- [ ] `grep -r "IdTag" frontend/src/` — zero results
- [ ] `grep -r "CorrelationId" frontend/src/` — zero results
- [ ] `frontend/src/atoms/IdTag.tsx` does not exist
- [ ] `frontend/src/atoms/CorrelationId.tsx` does not exist
- [ ] Click a Jobs row → `?corr=<uuid>` param set → correlation drawer opens
- [ ] Drawer opens with `?corr=<uuid>` in URL directly (deep-link)
- [ ] Row with `status === "running"` shows `StatusBadge` (not gray text badge)
- [ ] Row with `status === "timed_out"` shows hatched chip
- [ ] Row with valid `pool` shows `PoolChip size="sm"`; row with unrecognised pool string shows `EmptyCell`
- [ ] Row with null `scopeEntityId` shows `EmptyCell` in Scope column
- [ ] Row with `durationMs === null && status !== "running"` shows `EmptyCell` in Duration column
- [ ] Opening correlation drawer (`?corr=…`) triggers `narrow={true}` on `JobsTable`; Attempts column disappears
- [ ] Closing drawer restores Attempts column

## 7. Estimate + Risks

**Implementer time:** 2–3 hours.

**Non-obvious risks:**

1. **`rootRunId` is non-nullable on `JobRunView`** (unlike `EventView.rootRunId`). The Correlation cell never needs `EmptyCell` — but double-check the Zod schema before removing the null guard.

2. **Focus pulse animation lost**: old `JobsTable` applied `animate-[pulse_1.5s_ease-in-out_1]` via Tailwind on the focused `TableRow`. `Row` uses CSS transition for selected state, not pulse. Drop the pulse unless product wants it back.

3. **EmptyCell `label` prop**: the `···` running-duration placeholder uses a raw span by default. Check `EmptyCell.tsx` — if it accepts a `label` prop, prefer that.

4. **Narrow prop wiring**: `JobsPage` must read `params.get("corr")` and pass `narrow={!!corrParam}` to `JobsTable`. One-liner change in `JobsPage.tsx`.

## Open Questions

- [ ] Does `EmptyCell` accept a `label` prop for the `···` running-duration case, or is a raw span fine?
- [ ] Confirm with @dugshub: drop the `animate-pulse` on focused row (replace with Row's transition) or preserve it via `className` pass-through?

## References

- Phase 2 contracts: `specs/2026-04-25-design-vocabulary-phase-2-contracts.md`
- Design vocabulary overview: `specs/2026-04-24-design-vocabulary.md`
- `JobRunView` type: `frontend/src/features/jobs-events/types-jobs.ts`
- Refactored `EventsTable`: `frontend/src/organisms/EventsTable.tsx`
- Atoms: `frontend/src/atoms/{Row,ID,StatusBadge,EmptyCell,PoolChip,Timestamp,Duration}.tsx`
- Pool tokens: `frontend/src/atoms/pool-tokens.ts`
