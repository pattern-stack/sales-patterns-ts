# AUTH-7 — `ConnectionGrid` organism

**Owns:** `frontend/src/organisms/ConnectionGrid.tsx`, `frontend/src/__tests__/organisms/ConnectionGrid.test.tsx`
**Wave:** C (depends on Wave B)
**Depends on:** AUTH-6 (`ConnectionCard`), AUTH-3 (types)
**Spec:** `specs/auth/feature-components.md` §A.6 + §C.1 + §E.3

## Goal

Sectioned grid of `ConnectionCard`s. Default groupBy is `"category"` (LOCKED §E.3) — sections by `provider.category` in canonical order; within each section, `requires_reauth` floats to the top, then `connected`, then `disconnected`/unconnected.

## API

```ts
import type { ProviderRegistryEntry, IntegrationSummary } from "@/features/auth/types";

export interface ConnectionGridProps {
  providers: ProviderRegistryEntry[];
  integrationsByProvider: Map<string, IntegrationSummary>;
  onConnect: (provider: string) => void;
  onManage: (integrationId: string) => void;
  onReconnect: (integrationId: string) => void;
  groupBy?: "category" | "status" | "none";  // default "category"
}
```

## Composition

- Section header per group with count: `"Email · 2"`, `"Action required · 1"`, etc.
- Card grid: 3-col at ≥1024px, 2-col at ≥640px, 1-col below.
- Empty state: single `<Card>` with "No integrations yet" hint when `providers.length === 0` (won't happen in practice, but the slot exists).

## Sort/group rules

- `groupBy="category"`: section order = canonical category order (`crm`, `email`, `calendar`, `transcripts`, `comms`, `docs`). Within section: `requires_reauth` first, `connected` next, others last.
- `groupBy="status"`: `requires_reauth` first as one section, `connected` as one, then `disconnected`/unconnected as one. (Escape hatch — used for ops debugging views.)
- `groupBy="none"`: flat grid in `providers` array order.

Canonical category order should be a const exported from the file (small `CATEGORY_ORDER: readonly string[]`).

## Acceptance

- [ ] Default `groupBy="category"` matches §E.3 (locked decision).
- [ ] Card sort within section matches the rule above.
- [ ] Section count badge accurate.
- [ ] All three CTAs fire the right callback.
- [ ] Responsive grid columns work at 1024 / 640 breakpoints.
- [ ] No new color tokens. Section headers use existing muted-text token.
- [ ] Test: each `groupBy` mode, broken card floats within category, empty state.

## Out of scope

- Page-level layout / header (AUTH-9).
- ReauthBanner integration (AUTH-12 mounts that globally).
