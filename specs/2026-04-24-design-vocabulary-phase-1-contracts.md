# Design Vocabulary Phase 1 — Precise Contracts

**Issue:** [#47](https://github.com/pattern-stack/sales-patterns-ts/issues/47)
**Parent spec:** `specs/2026-04-24-design-vocabulary.md`
**Status:** Ready for implementer
**Last Updated:** 2026-04-24

---

## 1. Token additions — `frontend/src/app/theme-chalky-primary.css`

Add the following block inside `:root[data-theme="chalky-primary"]`, after the existing `--font-hand` declaration:

```css
/* ── Geometry ─────────────────────────────────────── */
--radius-sm:   4px;
--radius-md:   6px;
--radius-lg:   12px;
--radius-pill: 999px;

/* ── Density ──────────────────────────────────────── */
--row-height:      32px;
--row-height-cozy: 36px;
--row-pad-x:       20px;
--row-pad-y:       10px;

/* ── Spacing scale (4px base) ─────────────────────── */
--space-1: 4px;
--space-2: 8px;
--space-3: 12px;
--space-4: 16px;
--space-5: 20px;
--space-6: 24px;
--space-8: 32px;

/* ── Shadows (cool chalky, blue-tinted) ───────────── */
--shadow-1:      0 1px 0 rgba(42,42,61,0.04), 0 2px 4px rgba(42,42,61,0.05);
--shadow-2:      0 4px 14px rgba(42,42,61,0.08), 0 1px 2px rgba(42,42,61,0.05);
--shadow-3:      0 14px 36px rgba(42,42,61,0.14), 0 2px 4px rgba(42,42,61,0.06);
--chalk-inset:   inset 0 -1px 0 rgba(42,42,61,0.08), inset 0 1px 0 rgba(255,255,255,0.6);

/* ── Motion ───────────────────────────────────────── */
--motion-fast: 120ms;
--motion-mid:  200ms;
--motion-slow: 320ms;
--ease-out:    cubic-bezier(0.2, 0.8, 0.2, 1);

/* ── Domain status tokens (observability) ─────────── */
--status-pending:   220 14% 70%;
--status-running:   232 61% 59%;
--status-waiting:    44 71% 46%;
--status-completed: 217 60% 55%;
--status-failed:    345 65% 55%;
--status-timed_out: 345 65% 55%;
--status-canceled:  220 12% 60%;

/* ── Domain status fills (bg, ink) ────────────────── */
--status-pending-bg: 220 20% 93%;   --status-pending-ink: 220 14% 35%;
--status-running-bg: 232 61% 90%;   --status-running-ink: 232 61% 25%;
--status-waiting-bg:  44 71% 88%;   --status-waiting-ink:  44 71% 22%;
--status-completed-bg:217 60% 88%;  --status-completed-ink:217 60% 23%;
--status-failed-bg:  345 65% 90%;   --status-failed-ink:  345 65% 28%;
--status-timed_out-bg:345 65% 90%;  --status-timed_out-ink:345 65% 28%;
--status-canceled-bg: 220 12% 91%;  --status-canceled-ink: 220 12% 32%;
```

Add the `@keyframes pulseDot` animation in a separate top-level block (not inside `:root`):

```css
@keyframes pulseDot {
  0%, 100% { transform: scale(1);   opacity: 1;   }
  50%      { transform: scale(1.5); opacity: 0.55; }
}
```

---

## 2. `frontend/src/atoms/tokens.ts` — full file

```typescript
/**
 * Typed wrapper over CSS custom properties.
 * All values are references — CSS vars remain the source of truth.
 * Import T in atoms; never import raw hex or px strings elsewhere.
 */
export const T = {
  fz: {
    micro: "10.5px",  // mono meta: timestamps, counts
    tiny:  "11px",    // mono IDs, tags
    small: "12px",    // body small
    base:  "13px",    // body default
    md:    "14px",    // UI labels
    lg:    "16px",    // section titles (sans)
    xl:    "20px",    // page subtitle (sans-medium)
    xxl:   "24px",    // page title (serif)
    hero:  "32px",    // overview big numbers (serif)
  },
  font: {
    sans:  "var(--font-sans)",
    serif: "var(--font-serif)",
    mono:  "var(--font-mono)",
    hand:  "var(--font-hand)",
  },
  density: {
    rowH:    "var(--row-height-cozy)",
    rowPadX: "var(--row-pad-x)",
    rowPadY: "var(--row-pad-y)",
  },
  radius: {
    sm:   "var(--radius-sm)",
    md:   "var(--radius-md)",
    lg:   "var(--radius-lg)",
    pill: "var(--radius-pill)",
  },
  shadow: {
    s1:    "var(--shadow-1)",
    s2:    "var(--shadow-2)",
    s3:    "var(--shadow-3)",
    chalk: "var(--chalk-inset)",
  },
  motion: {
    fast: "var(--motion-fast)",
    mid:  "var(--motion-mid)",
    slow: "var(--motion-slow)",
    ease: "var(--ease-out)",
  },
  // state name → CSS var name for bg/ink/border derivation
  statusVar: {
    pending:   { bg: "--status-pending-bg",   ink: "--status-pending-ink",   dot: "--status-pending"   },
    running:   { bg: "--status-running-bg",   ink: "--status-running-ink",   dot: "--status-running"   },
    waiting:   { bg: "--status-waiting-bg",   ink: "--status-waiting-ink",   dot: "--status-waiting"   },
    completed: { bg: "--status-completed-bg", ink: "--status-completed-ink", dot: "--status-completed" },
    failed:    { bg: "--status-failed-bg",    ink: "--status-failed-ink",    dot: "--status-failed"    },
    timed_out: { bg: "--status-timed_out-bg", ink: "--status-timed_out-ink", dot: "--status-timed_out" },
    canceled:  { bg: "--status-canceled-bg",  ink: "--status-canceled-ink",  dot: "--status-canceled"  },
  } satisfies Record<string, { bg: string; ink: string; dot: string }>,
} as const;

export type StatusVariant = keyof typeof T.statusVar;
```

---

## 3. Atom contracts

All atoms live under `frontend/src/atoms/`. All atoms use `style` prop over Tailwind classes for token-driven values (CSS vars don't resolve inside Tailwind's JIT without safelisting). Use `cn()` from `@pattern-stack/frontend-patterns` only for conditional class merging where a Tailwind utility applies.

### `Chip` — `frontend/src/atoms/Chip.tsx`

Base pill primitive. No domain knowledge. All other pill atoms compose this.

```typescript
export interface ChipProps {
  children: React.ReactNode;
  /** Any valid CSS color, e.g. "hsl(var(--status-running-bg))" or "hsl(232 61% 90%)" */
  bgColor: string;
  /** Any valid CSS color — text + border ink */
  inkColor: string;
  size?: "sm" | "md" | "lg";
  /** 45-deg repeating stripe overlay for reserved/degraded states */
  hatched?: boolean;
  active?: boolean;
  onClick?: () => void;
  className?: string;
}
```

Sizes: `sm` → height 19px, fz 10.5px, px 9px. `md` → 21px, 11px, 10px. `lg` → 24px, 12px, 11px.

Behavior: `onClick` present → `cursor: pointer`. `active` → adds `inset 0 0 0 1.5px ${inkColor}` plus chalk inset. `hatched` → `repeating-linear-gradient(45deg, transparent 0 3px, ${inkColor with 0.13 alpha} 3px 4px)`.

### `PoolChip` — `frontend/src/atoms/PoolChip.tsx`

Composes `Chip`. Reads pool token for colors + Lucide icon.

```typescript
export interface PoolChipProps {
  pool: PoolId;
  size?: "sm" | "md" | "lg";
  iconSize?: number;
  showIcon?: boolean;
  showLabel?: boolean;
  active?: boolean;
  onClick?: () => void;
  className?: string;
}
```

Reserved pools render `hatched`. Default `iconSize`: 12px (sm/md), 14px (lg).

### `StatusBadge` — `frontend/src/atoms/StatusBadge.tsx`

Composes `Chip` + `StatusDot`. Reads `T.statusVar` for colors.

```typescript
export interface StatusBadgeProps {
  status: StatusVariant;
  size?: "sm" | "md" | "lg";
  withDot?: boolean;
  label?: string;
  className?: string;
}
```

`status === "timed_out"` → `hatched`. `status === "running"` + `withDot` → dot pulses. Pass colors as `hsl(var(--status-${status}-bg))` etc.

### `StatusDot` — `frontend/src/atoms/StatusDot.tsx`

Existing file — replace VARIANT_CLASS map with domain status CSS vars. Use `style={{ background: 'hsl(var(--status-running))', animation: pulse ? 'pulseDot 1.6s ease-in-out infinite' : 'none' }}` (NOT Tailwind `animate-pulse` which is opacity-only).

```typescript
export interface StatusDotProps {
  status: StatusVariant;
  size?: "sm" | "md";   // sm=6px, md=8px
  pulse?: boolean;       // auto-true when status==="running"
  label?: string;
  className?: string;
}
```

### `ID` — `frontend/src/atoms/ID.tsx`

Mono code for IDs. New atom; `IdTag` and `CorrelationId` stay until Phase 2 migration removes them.

```typescript
export interface IDProps {
  value: string;
  truncate?: number;     // default 8
  copyable?: boolean;    // default true
  muted?: boolean;
  className?: string;
}
```

Renders `<code role="button" tabIndex={0}>` when copyable. `title={value}` always. Truncate behavior: split on first `_` if present, else from start. `border-bottom: 1px dotted` when copyable. `font-family: var(--font-mono)`, `font-size: 11px`.

### `Timestamp` — `frontend/src/atoms/Timestamp.tsx`

Existing file. Style-only changes: add `style={{ fontFamily: 'var(--font-mono)', fontSize: T.fz.micro }}`. Keep `format="both"` tooltip behavior.

### `EmptyCell` — `frontend/src/atoms/EmptyCell.tsx`

```typescript
export interface EmptyCellProps {
  className?: string;
}
```

Renders `<span aria-hidden>—</span>` with mono 11px, muted color, `user-select: none`.

### `Hand` — `frontend/src/atoms/Hand.tsx`

Caveat annotation accent. Use sparingly per parent spec.

```typescript
export interface HandProps {
  children: React.ReactNode;
  size?: number;        // px, default 16
  color?: string;       // CSS color, default "hsl(var(--primary))"
  className?: string;
}
```

`font-family: var(--font-hand)`. No interaction.

### `Card` — `frontend/src/atoms/Card.tsx`

```typescript
export interface CardProps {
  children: React.ReactNode;
  title?: React.ReactNode;
  subtitle?: React.ReactNode;
  headerRight?: React.ReactNode;
  pad?: string;          // default "var(--space-4)"
  noPad?: boolean;
  className?: string;
  bodyClassName?: string;
}
```

Surface: `hsl(var(--card))` bg, 1px border, `var(--radius-lg)`, `var(--shadow-1)`. Header bar (when `title`): `var(--space-3) var(--space-4)` padding, bottom border, `hsl(var(--muted) / 0.25)` bg, sans 13px/600 title, mono 10.5px subtitle.

### `KV` — `frontend/src/atoms/KV.tsx`

Two-column key/value list for drawers.

```typescript
export interface KVProps {
  rows: Array<[label: React.ReactNode, value: React.ReactNode]>;
  labelWidth?: number;  // px, default 110
  className?: string;
}
```

`<dl>` w/ CSS grid. Mono 11.5px throughout; keys muted, values ink.

### `Sparkline` — `frontend/src/atoms/Sparkline.tsx`

```typescript
export interface SparklineProps {
  data: number[];
  width?: number;      // default 140
  height?: number;     // default 28
  color?: string;      // default "hsl(var(--muted-foreground))"
  fill?: string;
  strokeWidth?: number; // default 1.2
  markLast?: boolean;
}
```

Pure SVG, no animation. Empty/single-point inputs render empty SVG without error.

### `Row` — `frontend/src/atoms/Row.tsx`

Core clickable list row. Replaces ad-hoc `<tr>` patterns.

```typescript
export interface RowProps {
  children: React.ReactNode;
  onClick?: () => void;
  selected?: boolean;
  accentColor?: string;   // default "hsl(var(--primary))"
  height?: string;        // default "var(--row-height-cozy)"
  className?: string;
}
```

`cursor: pointer` when `onClick`. Hover → `hsl(var(--muted))` bg, transition `var(--motion-fast) var(--ease-out)`. Selected → muted bg + `border-left: 2px solid ${accentColor}`. Not selected → `border-left: 2px solid transparent` (stable layout). Use `min-height` not `height`. Padding `var(--row-pad-y) var(--row-pad-x)`. `tabIndex={0}` + `onKeyDown` for Enter when `onClick`.

---

## 4. Pool token registry — `frontend/src/atoms/pool-tokens.ts`

Full replacement. Lucide icons replace ASCII glyphs. Raw HSL triplets so callers can compose alpha variants.

```typescript
import type { LucideIcon } from "lucide-react";
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  DollarSign,
  Layers,
  MousePointer2,
  RefreshCcw,
  RotateCw,
  Sparkles,
} from "lucide-react";

export type PoolId =
  | "events_inbound"
  | "events_change"
  | "events_outbound"
  | "interactive"
  | "batch"
  | "onboarding"
  | "billing"
  | "crm_sync";

export interface PoolToken {
  id: PoolId;
  label: string;
  icon: LucideIcon;
  bgHsl: string;   // raw HSL triplet, no hsl() wrapper
  inkHsl: string;  // raw HSL triplet, no hsl() wrapper
  reserved: boolean;
}

export const POOL_TOKENS: Record<PoolId, PoolToken> = {
  events_inbound:  { id: "events_inbound",  label: "Events Inbound",  icon: ArrowDownToLine, bgHsl: "227 77% 86%", inkHsl: "227 77% 30%", reserved: true },
  events_change:   { id: "events_change",   label: "Events Change",   icon: RotateCw,        bgHsl: "261 62% 86%", inkHsl: "261 62% 30%", reserved: true },
  events_outbound: { id: "events_outbound", label: "Events Outbound", icon: ArrowUpFromLine, bgHsl: "331 70% 86%", inkHsl: "331 70% 30%", reserved: true },
  interactive:     { id: "interactive",     label: "Interactive",     icon: MousePointer2,   bgHsl: "214 77% 86%", inkHsl: "214 77% 30%", reserved: false },
  batch:           { id: "batch",           label: "Batch",           icon: Layers,          bgHsl: "261 56% 86%", inkHsl: "261 56% 28%", reserved: false },
  onboarding:      { id: "onboarding",      label: "Onboarding",      icon: Sparkles,        bgHsl: "327 61% 86%", inkHsl: "327 61% 30%", reserved: false },
  billing:         { id: "billing",         label: "Billing",         icon: DollarSign,      bgHsl: "232 61% 86%", inkHsl: "232 61% 28%", reserved: false },
  crm_sync:        { id: "crm_sync",        label: "CRM Sync",        icon: RefreshCcw,      bgHsl: "217 60% 86%", inkHsl: "217 60% 28%", reserved: false },
};

export const POOL_IDS: PoolId[] = Object.keys(POOL_TOKENS) as PoolId[];
```

`categoryClass` field is removed. `PoolChip` updated to use `bgHsl/inkHsl/icon`. `PoolLegend` and `TraceRow` continue compiling (they only call `<PoolChip pool={pool} />`).

---

## 5. Showcase page

Route: `/_showcase`, dev-only (`import.meta.env.DEV` guard).

```
frontend/src/pages/
  _ShowcasePage.tsx              main page
  _showcase/
    sections.tsx                 array of ShowcaseSection per atom
    CodeSnippet.tsx              <pre><code> wrapper with copy button
```

```typescript
export interface ShowcaseSection {
  id: string;
  title: string;
  render: () => React.ReactNode;
}
```

One `<section>` per atom, this order: Chip, PoolChip, StatusBadge, StatusDot, ID, Timestamp, EmptyCell, Hand, Card, KV, Sparkline, Row.

Per section: heading (serif 20px) + left column (rendered variants) + right column (code snippet).

Variants per atom:

| Atom | Variants |
|---|---|
| `Chip` | 3 sizes × plain + active + hatched |
| `PoolChip` | all 8 pools at sm; `events_inbound` at sm/md/lg; active state |
| `StatusBadge` | all 7 statuses at sm; running at md with dot; timed_out hatched |
| `StatusDot` | all 7 statuses; running with pulse |
| `ID` | plain, muted, copyable (with prefix, without prefix) |
| `Timestamp` | relative, absolute, both (date ~2h ago) |
| `EmptyCell` | single render |
| `Hand` | sizes 14/16/20; default + accent color |
| `Card` | no header, with header+subtitle+headerRight, noPad |
| `KV` | 5 rows, labelWidth default and 80px |
| `Sparkline` | line-only; with fill; with markLast; flat data; single-point |
| `Row` | default; hover (static mock); selected; selected with accentColor |

Top of page: debug bar showing resolved CSS var values for `--row-height-cozy`, `--radius-lg`, `--shadow-1` via `getComputedStyle` in a `useEffect`. Confirms tokens landed.

---

## 6. Files touched

```
frontend/src/app/
  theme-chalky-primary.css                MODIFY  add geometry/density/shadow/motion/status tokens

frontend/src/atoms/
  tokens.ts                               CREATE  T const, type ramp, status map
  pool-tokens.ts                          MODIFY  bgHsl/inkHsl/icon (LucideIcon)/reserved; remove categoryClass
  Chip.tsx                                CREATE  base pill primitive
  PoolChip.tsx                            MODIFY  compose Chip; use bgHsl/inkHsl; Lucide icon
  StatusBadge.tsx                         CREATE  compose Chip + StatusDot
  StatusDot.tsx                           MODIFY  domain status CSS vars; pulseDot via style
  ID.tsx                                  CREATE  mono code with copy
  Timestamp.tsx                           MODIFY  add mono font + 10.5px via style
  EmptyCell.tsx                           CREATE  em dash, muted mono
  Hand.tsx                                CREATE  Caveat annotation
  Card.tsx                                CREATE  bordered surface with optional header
  KV.tsx                                  CREATE  two-column dl grid
  Sparkline.tsx                           CREATE  inline SVG line chart
  Row.tsx                                 CREATE  clickable list row
  index.ts                                MODIFY  add exports

frontend/src/pages/
  _ShowcasePage.tsx                       CREATE  dev-only showcase
  _showcase/sections.tsx                  CREATE  section definitions
  _showcase/CodeSnippet.tsx               CREATE  pre/code wrapper

frontend/src/app/routes.tsx               MODIFY  add /_showcase route (dev-only guard)
```

`IdTag`, `CorrelationId`, `Duration`, `LiveIndicator`, existing `POOL_TOKENS`, `POOL_IDS` exports stay unchanged. `IdTag`/`CorrelationId` are NOT deleted — Phase 2 migrates callers and removes them.

---

## 7. Index barrel — `frontend/src/atoms/index.ts`

Add to existing exports:

```typescript
export { T } from "./tokens";
export type { StatusVariant } from "./tokens";

export { Chip } from "./Chip";
export type { ChipProps } from "./Chip";

export { StatusBadge } from "./StatusBadge";
export type { StatusBadgeProps } from "./StatusBadge";

export { ID } from "./ID";
export type { IDProps } from "./ID";

export { EmptyCell } from "./EmptyCell";
export type { EmptyCellProps } from "./EmptyCell";

export { Hand } from "./Hand";
export type { HandProps } from "./Hand";

export { Card } from "./Card";
export type { CardProps } from "./Card";

export { KV } from "./KV";
export type { KVProps } from "./KV";

export { Sparkline } from "./Sparkline";
export type { SparklineProps } from "./Sparkline";

export { Row } from "./Row";
export type { RowProps } from "./Row";
```

---

## 8. Acceptance criteria

Phase 1 done when ALL pass:

1. **Typecheck** — `tsc --noEmit` exits 0; no new errors vs main.
2. **Lint** — `biome check frontend/src/atoms` exits 0; no `biome-ignore` added.
3. **Console clean** — `/_showcase` loads with zero errors/warnings (caught clipboard-API-on-HTTP errors OK).
4. **All 12 atoms render** — every section visible; no `undefined` text, no blanks.
5. **StatusDot pulses** — running dot animates via `pulseDot` keyframe (NOT Tailwind `animate-pulse`).
6. **Pool chips use Lucide icons** — zero ASCII glyphs anywhere in the app post-migration of `pool-tokens.ts`.
7. **Reserved pools hatch** — `events_inbound/change/outbound` chips show 45-deg stripes.
8. **PoolLegend, TraceRow, StatCard compile unchanged** — Phase 1 does not touch these files.
9. **Visual review** — human confirms on `/_showcase`: chunky pastel chips with chalk inset, running dot pulses, reserved pools hatch, Row hover visible, Card has paper-surface feel, KV mono-aligned.
