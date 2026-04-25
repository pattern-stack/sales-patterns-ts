# Design Vocabulary Phase 2 — Events Page Refactor

**Issue:** [#47](https://github.com/pattern-stack/sales-patterns-ts/issues/47)
**Parent spec:** `specs/2026-04-24-design-vocabulary.md`
**Phase 1 contracts:** `specs/2026-04-24-design-vocabulary-phase-1-contracts.md`
**Status:** Ready for implementer
**Last Updated:** 2026-04-25

---

## Overview

Refactor the Events page visual/interaction layer to use Phase 1 design
vocabulary atoms throughout. No backend changes, no new routes, no new data
fetching. After this issue every rendered primitive in the Events surface
traces to a named atom.

## Architecture

```
EventsPage
  ├── TimeRangePicker          (unchanged)
  ├── SearchInput              (token-alignment only, no structural change)
  ├── PoolLegend               → "All pools" button becomes <Chip>
  └── EventsTable
        └── per item: <Row onClick selected focused>
              ├── Timestamp    (existing atom, keep)
              ├── PoolChip     (existing atom, keep) | EmptyCell
              ├── ID copyable  (Type column — replaces plain font-mono text)
              ├── ID           (Scope column — replaces IdTag)
              ├── ID copyable onClick | EmptyCell  (Correlation column — replaces CorrelationId)
              ├── StatusBadge  (replaces <Badge variant=…>)
              └── ID | EmptyCell  (Source column)

CorrelationTraceDrawerMount
  └── Sheet (keep)
        ├── ID copyable        (rootRunId display — replaces raw font-mono div)
        ├── Card               (wraps summary + timeline body)
        ├── KV ×5              (events / jobs / completed / running / failed counts)
        └── TraceRow ×N
              └── Row          (replaces <button> shell)
                    ├── ID     (title — replaces plain font-mono span)
                    ├── StatusBadge  (job status subtitle — replaces text)
                    ├── PoolChip     (existing atom, keep)
                    ├── Duration     (existing atom, keep)
                    └── Timestamp    (existing atom, keep)
```

## 1. Migration Table

| File | Current shape (key imports + renders) | Target shape |
|------|--------------------------------------|--------------|
| `frontend/src/organisms/EventsTable.tsx` | Imports `Badge`, `CorrelationId`, `IdTag`, `Table*`; inline `—` spans; `STATUS_VARIANT` map; local `isPoolId` | Import `Row`, `ID`, `StatusBadge`, `EmptyCell`; remove `Badge`, `CorrelationId`, `IdTag`; remove `STATUS_VARIANT`; remove local `isPoolId` |
| `frontend/src/organisms/CorrelationTraceDrawerMount.tsx` | Raw `font-mono div` for rootRunId; ad-hoc `<span>` cluster for summary stats | `<ID>` for rootRunId; `<Card>` + `<KV>` for summary |
| `frontend/src/molecules/TraceRow.tsx` | `<button>` shell; plain `font-mono span` for title; subtitle text for job status; local `isPoolId` | `<Row>`; `<ID>` for title; `<StatusBadge>` for job status; remove local `isPoolId` |
| `frontend/src/molecules/PoolLegend.tsx` | Ad-hoc `<button>` with raw Tailwind classes for "All pools" | `<Chip label="All pools" active={selected===null}>` |
| `frontend/src/molecules/SearchInput.tsx` | `Input` with `font-mono text-sm` inline | Same structure; align `className` to token vars if Phase 1 defines them; otherwise leave + add TODO comment |
| `frontend/src/atoms/index.ts` | Phase 1 atoms exported | Verify `Chip`, `StatusBadge`, `ID`, `EmptyCell`, `Card`, `KV`, `Row` are exported (Phase 1 owns the edit; Phase 2 only reads) |

## 2. EventsTable Rewrite Contract

### Row shell

```typescript
<Row
  key={item.id}
  onClick={() => onSelectCorrelation?.(item.rootRunId ?? "")}
  selected={item.id === focusId}
  data-testid="events-row"
  data-event-id={item.id}
>
  {/* 7-column grid children — see column layout below */}
</Row>
```

`Row` owns `--hover-bg` on hover and `--row-selected-bg` + accent `border-left` when `selected={true}`. Scroll-into-view on focusId mount: keep the existing `useRef` + `useEffect` pattern in EventsTable (Row doesn't own this).

### Column layout

Columns are defined via CSS grid on the wrapper element that holds all rows. Grid template:

```
grid-template-columns: 120px 110px 1fr 130px 140px 90px 80px
```

Columns (left to right): When · Pool · Type · Scope · Correlation · Status · Source.

`Type` column is `1fr` — event type strings are long (e.g. `crm.opportunity.synced`). Apply `min-w-0` on the `ID` wrapper or use the atom's `truncate` prop to prevent blowout.

### Cell contracts per column

**When**
```typescript
<Timestamp value={item.occurredAt} format="both" />
// no change from current
```

**Pool**
```typescript
isPoolId(item.pool)
  ? <PoolChip pool={item.pool} size="sm" />
  : <EmptyCell />
// remove local isPoolId helper; import POOL_IDS from ../atoms/pool-tokens
```

**Type**
```typescript
<ID value={item.type} copyable={true} />
// replaces: <TableCell className="font-mono text-xs">{item.type}</TableCell>
```

**Scope**
```typescript
<ID value={`${item.aggregateType}_${item.aggregateId}`} copyable={false} />
// replaces: <IdTag id={…} copyable={false} />
```

**Correlation**
```typescript
item.rootRunId
  ? <ID
      value={item.rootRunId}
      prefix="corr"
      truncate={8}
      copyable={true}
      onClick={() => onSelectCorrelation?.(item.rootRunId)}
    />
  : <EmptyCell />
```

**Status**
```typescript
<StatusBadge status={item.status} />
// remove STATUS_VARIANT constant
```

**Source**
```typescript
item.source
  ? <ID value={item.source} copyable={false} />
  : <EmptyCell />
// directional arrows dropped — "inbound"/"emitted" label is sufficient
// FLAG: confirm with product that arrows are not load-bearing (see §Open Questions)
```

### Imports delta

Remove: `Badge`, `CorrelationId`, `IdTag`, `Table`, `TableBody`, `TableCell`, `TableHead`, `TableHeader`, `TableRow`.

Add: `Row`, `ID`, `StatusBadge`, `EmptyCell`.

Keep: `PoolChip`, `Timestamp`, `Skeleton`, `cn`.

## 3. PoolLegend Rewrite Contract

```typescript
// Before: ad-hoc <button> with raw Tailwind active/inactive classes
// After:
<Chip
  bgColor="hsl(var(--muted))"
  inkColor="hsl(var(--muted-foreground))"
  size="sm"
  active={selected === null}
  onClick={() => onSelect(null)}
  aria-label="All pools"
>
  All pools
</Chip>
```

Pool buttons wrapping `<PoolChip>` keep their current structure with `onClick` on the existing `<button>` wrapper. PoolChip itself doesn't accept `onClick` directly — leave the button shell.

No other change to `PoolLegend`.

## 4. SearchInput Refactor Contract

No structural change. The component wraps `Input` from `@pattern-stack/frontend-patterns` — that stays.

The Phase 1 type ramp now exposes `--fz-*` CSS vars. Update the className to use `T.fz.small` via inline style if convenient, OR leave Tailwind `text-sm` and add:

```typescript
// TODO(phase-2-followup): align font-size with --fz-small token
```

Dimensions: `Input` inherits full width from its parent `div` in `EventsPage` (`flex-1 min-w-[240px]`). No size change.

## 5. TraceRow Refactor Contract

```typescript
// Shell: replace <button> with <Row>
<Row
  onClick={onOpen}
  data-testid="trace-row"
  data-kind={item.kind}
  data-item-id={id}
  className={indent === 1 ? "ml-6" : undefined}
>
  <span className="font-mono text-sm text-muted-foreground pt-0.5">
    {icon}
  </span>
  <div className="flex-1 min-w-0">
    <div className="flex flex-wrap items-center gap-2">
      <ID value={title} copyable={false} />
      {isPoolId(pool) && <PoolChip pool={pool} size="sm" />}
      {durationMs !== null && <Duration ms={durationMs} />}
    </div>
    <div className="text-xs text-muted-foreground mt-0.5 truncate">
      {item.kind === "event"
        ? <ID value={subtitle} copyable={false} />
        : <StatusBadge status={subtitle} />}
    </div>
    {error && (
      <div className="text-xs text-destructive mt-0.5 truncate">{error}</div>
    )}
  </div>
  <Timestamp value={item.at} format="both" />
</Row>
```

Remove: local `isPoolId` helper + `POOL_IDS_SET` constant. Import `POOL_IDS` from `../atoms/pool-tokens` and derive the check from it.

Remove: `cn` import if `Row` accepts `className` directly and no other `cn` usage remains.

## 6. CorrelationTraceDrawerMount Refactor Contract

```typescript
// rootRunId display (replaces raw font-mono div):
<ID value={rootRunId} copyable={true} />

// Summary stats block (replaces ad-hoc <span> cluster):
<Card pad="var(--space-3)">
  <KV
    rows={[
      ["Events", query.data.summary.events],
      ["Jobs", query.data.summary.jobs],
      ["Completed", query.data.summary.completed],
      ["Running", query.data.summary.running],
      ["Failed", query.data.summary.failed],
    ]}
  />
</Card>

// Timeline body (wrapped in Card):
<Card pad="var(--space-4)">
  {/* loading skeleton / error / empty / TraceRow list — unchanged */}
</Card>
```

`Sheet` and `SheetContent`/`SheetHeader`/`SheetTitle` remain unchanged. `useNavigate`, `useSearchParams`, `useCorrelation` hook, close/goToEvent/goToJob handlers — all unchanged.

Open: if `Card` adds padding that compounds with `SheetContent`'s own padding and looks over-padded, use a smaller `pad` value or `noPad`. Verify visually.

## 7. Old Atoms Retirement

| Atom | File | Decision | Rationale |
|------|------|----------|-----------|
| `IdTag` | `frontend/src/atoms/IdTag.tsx` | FLAG — do not delete yet | Replaced by `ID`. Jobs page (Phase 3 scope) still references it. Add `@deprecated` JSDoc. |
| `CorrelationId` | `frontend/src/atoms/CorrelationId.tsx` | FLAG — do not delete yet | Replaced by `ID` with `prefix="corr"` + `onClick`. Same Phase 3 gate. Add `@deprecated` JSDoc. |
| `Duration` | `frontend/src/atoms/Duration.tsx` | KEEP | No replacement. Used in `TraceRow` for job duration. Evaluate in Phase 3. |
| `LiveIndicator` | `frontend/src/atoms/LiveIndicator.tsx` | KEEP | Used in `EventsPage` header actions. Not in scope. |

After this PR merges, add to `IdTag.tsx` and `CorrelationId.tsx`:
```typescript
/** @deprecated Use the `ID` atom from Phase 1. Remove after Phase 3 (Jobs page refactor). */
```

## 8. Visual Contract

- **Hover row**: `Row` applies `background: hsl(var(--hover-bg))` on hover. No `hover:bg-muted` in `EventsTable` or `TraceRow`.
- **Selected row**: `Row selected={true}` applies `background: hsl(var(--row-selected-bg))` + `border-left: 2px solid hsl(var(--primary))`. This is the `focusId` row.
- **Focus animation**: keep existing `useRef`/`useEffect` scroll-into-view pattern in EventsTable.
- **Pool chip consistency**: `<PoolChip pool={x} size="sm" />` in table rows and `<PoolChip pool={x} size="sm" />` in `PoolLegend` are identical atom instances — same visual output.
- **Status badge**: `processed` status must render in a meaningful variant (likely `completed`), not gray text. `StatusBadge` owns the variant map.
- **Correlation column**: `EmptyCell` where `rootRunId` is null; `ID` copyable with `onClick` → drawer when non-null.
- **Type column**: `ID` copyable — clicking copies the full event type string to clipboard.
- **Console clean**: no unmatched `aria-label`, no missing `key`, no hydration warnings. Verify under both chalky-primary and chalkboard themes.

## 9. Acceptance Criteria

- [ ] `cd frontend && node_modules/.bin/tsc -b --noEmit` passes
- [ ] Biome lint clean, no `biome-ignore` suppressions added
- [ ] `/events` returns HTTP 200
- [ ] Browser console empty under chalky-primary theme
- [ ] Browser console empty under chalkboard theme
- [ ] Click an Events row → `?corr=<uuid>` param set → drawer opens
- [ ] Press Esc (or click backdrop) → drawer closes, `corr` param cleared
- [ ] Navigate to `/events?corr=<valid-uuid>` directly → drawer opens without row click
- [ ] Click a pool chip in legend → table filters; click "All pools" → filter clears
- [ ] Row with null `rootRunId` shows `EmptyCell` in Correlation column (not blank, not raw span)
- [ ] Row with null `pool` shows `EmptyCell` in Pool column
- [ ] `IdTag` and `CorrelationId` carry `@deprecated` JSDoc comments

## 10. Estimate

**Implementer time:** 3–4 hours.

**Non-obvious risks:**

1. **Row atom shape**: Phase 1's `Row` is a grid `div` (confirmed in `Row.tsx`). All `Table*` imports are removed and a CSS grid template replaces them. Spec assumes this — verified before implementer starts.

2. **Type column truncation**: event type strings like `crm.opportunity.field_values.synced` are long. The `1fr` grid column needs `min-w-0` on its child or the `ID` atom's `truncate` prop to clip gracefully at small viewport widths. Test at 1280px wide.

3. **Drawer padding compounding**: `Card` inside `SheetContent` may double-pad. Visual review required; reduce `pad` or `noPad` if it looks over-padded.

## Open Questions

- [ ] Source column directional arrows (`↓ inbound`, `↑ emitted`): confirm with @dugshub that dropping them in favor of plain `inbound`/`emitted` text is acceptable.
- [ ] Should `KV` show "Failed" in destructive color when count > 0? Currently passes through neutral; flag if you want a variant.

## References

- Design vocabulary overview: `specs/2026-04-24-design-vocabulary.md`
- Phase 1 contracts: `specs/2026-04-24-design-vocabulary-phase-1-contracts.md`
- `EventView` type: `frontend/src/features/jobs-events/types.ts`
- `TimelineItem` type: `frontend/src/features/jobs-events/types-jobs.ts`
- Atoms (existing): `frontend/src/atoms/{IdTag,CorrelationId,Duration,LiveIndicator,PoolChip,Timestamp,StatusDot,pool-tokens}.ts(x)`
- Organisms: `frontend/src/organisms/{EventsTable,CorrelationTraceDrawerMount}.tsx`
- Molecules: `frontend/src/molecules/{PoolLegend,SearchInput,TraceRow}.tsx`
