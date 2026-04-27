# AUTH-2 — `ScopeChip` atom

**Owns:** `frontend/src/atoms/ScopeChip.tsx`, `frontend/src/__tests__/atoms/ScopeChip.test.tsx`, `frontend/src/atoms/index.ts` (re-export)
**Wave:** A (parallelizable with AUTH-1, AUTH-3)
**Depends on:** none (composes existing `Chip` atom)
**Spec:** `specs/auth/feature-components.md` §A.2

## Goal

Render a single OAuth scope as a labeled chip with optional icon and granted/pending state. Reuses the existing `Chip` atom; adds the granted/pending semantics.

## API

```ts
import type { LucideIcon } from "lucide-react";

export interface ScopeChipProps {
  label: string;
  icon?: LucideIcon;     // optional, e.g. Eye, Pencil, Calendar
  granted?: boolean;     // default true; false = pending consent (hatched)
  size?: "sm" | "md";    // default "sm"
}
```

## Acceptance

- [ ] Composes the existing `<Chip>` atom (don't reinvent — pass `variant="ghost"` or muted palette).
- [ ] When `granted` is `true` (or undefined): rendered with muted palette, icon + label inline.
- [ ] When `granted={false}`: pass `hatched={true}` to `Chip` (mirrors `timed_out` visual vocabulary). Icon stays visible.
- [ ] Icon (when provided): rendered with `aria-hidden`, sized to match chip text height.
- [ ] No provider-specific logic — purely presentational.
- [ ] Test: granted, pending (hatched), with/without icon, both sizes.

## Out of scope

- The mapping from scope-string to LucideIcon — that's done in `PROVIDER_REGISTRY` (AUTH-3).
- Tooltip on hover with full scope description — defer.
