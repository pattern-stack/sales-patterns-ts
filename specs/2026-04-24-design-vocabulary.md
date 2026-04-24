# Design Vocabulary for Observability Dashboard

**Date:** 2026-04-24
**Status:** Proposed
**Owner:** dug + Claude
**Related:** `Jobs and Event System/` (reference design), `frontend/src/app/theme-chalky-primary.css`, `@pattern-stack/frontend-patterns@0.2.0-alpha.11`

## Problem

The shipped UI consumes the package's color tokens correctly but inherits Tailwind defaults for everything else — geometry, type ramp, density, chip treatment, row-interaction language, motion. Hand-rolled organisms (`EventsTable`, `JobsTable`, `OverviewGantt`, `OverviewStats`, `CorrelationTraceDrawerMount`, `PoolLegend`, `StatCard`, `TraceRow`) each made their own micro-decisions, all defaults, so the surface reads as "no design." The reference design in `Jobs and Event System/` was the intended vocabulary; it never landed.

Polishing one page at a time treats the symptom. The fix is to land the missing layer-0: an app-local design vocabulary (tokens + atoms) that every organism composes against.

## Non-goals

- Replacing `@pattern-stack/frontend-patterns`. We compose against it; this spec layers ABOVE it.
- Upstream contributions (yet). Build locally, promote later when the vocabulary stabilizes.
- Re-architecting layouts. `DashboardTemplate` stays.
- Restoring the reference design pixel-for-pixel. We're extracting *intent*, not literal markup.
- Touching backend, data flow, or fixing empty Correlation/Source columns (separate work).

## Success criteria

- **Token-driven**: every spacing, radius, font-size, and color in app-local atoms references a token. Zero hand-typed hex/px in the new atoms.
- **Inheritable**: organisms compose atoms; restyling an atom restyles every consuming organism without per-page edits.
- **Visible identity**: a stranger comparing screenshots before/after can name the design language ("serif titles, mono data, chunky pastel chips with dot indicators, generous row height").
- **No regressions**: console clean, network clean, all interactions still work.

## Vocabulary

### 1. Geometry tokens (new)

Add to `frontend/src/app/theme-chalky-primary.css` under `:root[data-theme="chalky-primary"]`:

```css
/* Geometry */
--radius-sm: 4px;
--radius-md: 6px;     /* default — chips, buttons */
--radius-lg: 12px;    /* cards, drawers */
--radius-pill: 999px;

/* Density */
--row-height: 32px;       /* table rows, default */
--row-height-cozy: 40px;  /* events/jobs main lists */
--row-pad-x: 20px;
--row-pad-y: 10px;

/* Spacing scale (4px base) */
--space-1: 4px;
--space-2: 8px;
--space-3: 12px;
--space-4: 16px;
--space-5: 20px;
--space-6: 24px;
--space-8: 32px;

/* Shadows (cool chalky paper, blue-tinted) */
--shadow-1: 0 1px 0 rgba(42,42,61,0.04), 0 2px 4px rgba(42,42,61,0.05);
--shadow-2: 0 4px 14px rgba(42,42,61,0.08), 0 1px 2px rgba(42,42,61,0.05);
--shadow-3: 0 14px 36px rgba(42,42,61,0.14), 0 2px 4px rgba(42,42,61,0.06);
--chalk-inset: inset 0 -1px 0 rgba(42,42,61,0.08), inset 0 1px 0 rgba(255,255,255,0.6);

/* Motion */
--motion-fast: 120ms;
--motion-mid: 200ms;
--motion-slow: 320ms;
--ease-out: cubic-bezier(0.2, 0.8, 0.2, 1);
```

### 2. Type ramp (formalize in tokens.ts)

```ts
// frontend/src/atoms/tokens.ts
export const T = {
  // Type sizes (px)
  fz: {
    micro: 10.5,   // mono meta — "2m ago", "12 events"
    tiny:  11,     // mono IDs, tags
    small: 12,     // body small
    base:  13,     // body
    md:    14,     // ui labels
    lg:    16,     // section titles (sans)
    xl:    20,     // page subtitle (sans-medium)
    xxl:   24,     // page title (serif)
    hero:  32,     // overview big numbers (serif)
  },
  font: {
    sans:  "var(--font-sans)",
    serif: "var(--font-serif)",
    mono:  "var(--font-mono)",
    hand:  "var(--font-hand)",   // for annotations only
  },
  // Density bundles (one import for organisms)
  density: {
    rowH:    "var(--row-height-cozy)",
    rowPadX: "var(--row-pad-x)",
    rowPadY: "var(--row-pad-y)",
  },
} as const;
```

The `--font-*` variables are already declared in `theme-chalky-primary.css`. `tokens.ts` is the typed wrapper organisms import; CSS vars stay the source of truth.

### 3. App-local atoms

Build under `frontend/src/atoms/`:

| Atom | Purpose | Composes |
|---|---|---|
| `Chip` | Generic pill — pool, tag, count | div + tokens |
| `PoolChip` | `Chip` preset for pool tokens (icon + label, reserved hatching) | Chip + pool-tokens |
| `StatusBadge` | Status pill with optional dot | Chip + StatusDot |
| `StatusDot` | Pulse-able status dot | div + keyframes |
| `ID` | Mono code for IDs (truncate + copy on click) | code element |
| `Timestamp` | "2m ago" / absolute on hover | abbr + fmtAgo |
| `EmptyCell` | The `—` glyph, muted | span |
| `Hand` | Handwritten annotation accent (use sparingly) | span + var(--font-hand) |
| `Card` | Bordered surface w/ optional title bar | div + tokens |
| `KV` | Two-column key/value list (drawers) | dl |
| `Sparkline` | Tiny inline chart (overview stats) | svg |
| `Row` | Clickable list row with hover/active/selected states | div + tokens |

Two specifically address Pass 2's findings:
- **`Row`** — opinionated `cursor: pointer`, hover bg shift, optional `borderLeft: 2px solid var(--accent)` for selected. Replaces ad-hoc `<tr>` styling in tables.
- **`Chip`/`PoolChip`/`StatusBadge`** — replaces the washed-out `badge-category-*` raw classes; chip atoms own the contrast decision once.

Each atom file ≤ 80 lines, no inline magic numbers. Stories/usage examples in a `_showcase.tsx` per atom (dev-only, not routed).

### 4. Composition rules

- Organisms (in `frontend/src/organisms/`) import only from `frontend/src/atoms/` and `@pattern-stack/frontend-patterns`. **Never** raw Tailwind utilities for spacing/radius/color — use tokens via atoms.
- Page components in `frontend/src/pages/` import only from organisms + layout templates.
- One exception: `cn()` from frontend-patterns for conditional class merging. No bare hex/px/font-family strings outside `tokens.ts` and `theme-chalky-primary.css`.

### 5. Migration plan

**Phase 1 — vocabulary** (this spec): tokens + atoms + showcase. No organism changes yet. Validates the system in isolation. PR #1.

**Phase 2 — Events page** (proof): rewrite `EventsTable`, `PoolLegend`, `SearchInput`, `TraceRow` against atoms. Adopt `Row` for clickable rows. Set the bar. PR #2.

**Phase 3 — Jobs page** (propagate): same atoms, smaller diff. PR #3.

**Phase 4 — Overview page**: `StatCard` becomes `BigStat` w/ Sparkline; `OverviewGantt` keeps custom rendering but absorbs token-driven row heights / pool chip styling. PR #4.

Each phase passes typecheck/lint/tests + a browser-pilot visual verification before merging.

### 6. Promotion path (later, not now)

After phase 4 ships and the vocabulary is stable, evaluate which atoms promote to `@pattern-stack/frontend-patterns`:
- **Strong candidates**: `Chip`, `StatusBadge`, `StatusDot`, `ID`, `Timestamp`, `EmptyCell`, `Row`, `KV` — domain-agnostic, shape data-dense apps.
- **Weak candidates**: `PoolChip` (dealbrain-specific), `Sparkline` (overlaps existing chart libs).
- **Geometry tokens** (radius / row-height / spacing scale) are the single biggest upstream ask; package currently exposes color but not geometry. Target a dedicated PR.

## Decisions (locked 2026-04-24)

1. **Density: 36px cozy** — `--row-height-cozy: 36px`. Operator-dashboard density without feeling cramped at hover-target size.
2. **Handwritten `Caveat`: kept, scoped** — limit to 2 use sites: (a) parent-event annotation inside trace drawer, (b) a future `<OffRecord>` atom for designer/dev marks. NOT used for any user-actionable copy.
3. **Status palette: 7 app-local domain tokens** added to `theme-chalky-primary.css`. The package's 5 generic `--status-*` tokens (success/warning/error/info/neutral) are kept intact — we add 7 domain tokens alongside:

   ```css
   /* Domain status — observability events/jobs */
   --status-pending:    220 14% 70%;  /* dove gray */
   --status-running:    232 61% 59%;  /* blueberry — same as primary */
   --status-waiting:    44  71% 46%;  /* butter yellow */
   --status-completed:  217 60% 55%;  /* deep blue */
   --status-failed:     345 65% 55%;  /* rose */
   --status-timed_out:  345 65% 55%;  /* rose (with hatch pattern in atom) */
   --status-canceled:   220 12% 60%;  /* slate gray */
   ```
   `StatusDot` and `StatusBadge` atoms read these via a state→token map.

4. **Pool icons: Lucide** — drop ASCII glyphs from `pool-tokens.ts`. Mapping:
   - `events_inbound` → `ArrowDownToLine`
   - `events_change` → `RotateCw`
   - `events_outbound` → `ArrowUpFromLine`
   - `interactive` → `MousePointer2`
   - `batch` → `Layers`
   - `onboarding` → `Sparkles`
   - `billing` → `DollarSign`
   - `crm_sync` → `RefreshCcw`
   Icons sized 12px in chips, 16px in legend.

## Out of scope (will become its own spec)

- Geometry tokens contributed to `@pattern-stack/frontend-patterns`.
- Two-pane Events layout (list + always-on detail drawer) from the reference design.
- Trace timeline visualization redesign.
- Live update / streaming events ticker.
- Empty Correlation/Source/Pool data backend issues.

## Estimate

- Phase 1: 1 day (vocabulary + showcase)
- Phase 2: 1 day (Events refactor)
- Phase 3: 0.5 day (Jobs)
- Phase 4: 0.5 day (Overview)
- **Total: ~3 days of focused work**, four small PRs, four browser-pilot verification passes.
