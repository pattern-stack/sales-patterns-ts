# AUTH-4 — `ConnectionStatusBadge` molecule

**Owns:** `frontend/src/molecules/ConnectionStatusBadge.tsx`, `frontend/src/__tests__/molecules/ConnectionStatusBadge.test.tsx`, `frontend/src/molecules/index.ts` (re-export)
**Wave:** B (depends on AUTH-3 for `IntegrationStatus` type)
**Depends on:** AUTH-3 (`IntegrationStatus` from `features/auth/types.ts`)
**Spec:** `specs/auth/feature-components.md` §A.3

## Goal

Single component that maps `IntegrationStatus` → existing `StatusVariant` palette. Single source of truth for "what color is `requires_reauth`."

## API

```ts
import type { IntegrationStatus } from "@/features/auth/types";

export interface ConnectionStatusBadgeProps {
  status: IntegrationStatus;
  lastRefreshedAt?: string | null;  // ISO; surfaces as tooltip when present
  size?: "sm" | "md" | "lg";
}
```

## Status mapping (LOCKED — spec §A.3 + §E.1)

| Auth status | Reuses `StatusVariant` |
|---|---|
| `connected` | `completed` (green) |
| `requires_reauth` | `failed` (red) — **deliberate**; broken integrations unmissable |
| `disconnected` | `canceled` (muted) |
| `refreshing` | `running` (pulse via `withDot` if `StatusBadge` supports) |
| `error` | `timed_out` (hatched) |

## Acceptance

- [ ] Composes `<StatusBadge>` atom — does not introduce new color tokens.
- [ ] Mapping table above implemented as a const object — no inline switch.
- [ ] `lastRefreshedAt` rendered as a `title` attribute (native tooltip) using `Timestamp` atom's relative format ("2 minutes ago"). No tooltip when null/undefined.
- [ ] All 5 states render distinct visuals.
- [ ] Test covers each status.

## Out of scope

- Click handlers (parent owns).
- Toast/banner mounting (AUTH-12).
