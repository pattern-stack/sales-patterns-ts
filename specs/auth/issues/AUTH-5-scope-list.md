# AUTH-5 — `ScopeList` molecule

**Owns:** `frontend/src/molecules/ScopeList.tsx`, `frontend/src/__tests__/molecules/ScopeList.test.tsx`, `frontend/src/molecules/index.ts`
**Wave:** B (parallelizable with AUTH-4, AUTH-6)
**Depends on:** AUTH-2 (`ScopeChip`)
**Spec:** `specs/auth/feature-components.md` §A.5

## Goal

Render an array of OAuth scopes as flex-wrapped `ScopeChip` atoms with empty-state and density variants.

## API

```ts
import type { LucideIcon } from "lucide-react";

export interface ScopeListProps {
  scopes: Array<{
    key: string;
    label: string;
    icon?: LucideIcon;
    granted?: boolean;
  }>;
  emptyHint?: string;             // "No scopes recorded — reconnect to refresh"
  density?: "compact" | "comfortable";  // default "compact"
}
```

## Acceptance

- [ ] Composes `<ScopeChip>` atoms in a flex-wrap container.
- [ ] When `scopes.length === 0`: render `<EmptyCell>` (atom) with the `emptyHint` text, OR a default fallback if `emptyHint` not provided.
- [ ] Density: `compact` = `gap-1`; `comfortable` = `gap-2`. Use existing density tokens from `tokens.ts` if present.
- [ ] Stable order: render in array order; do NOT re-sort by granted status (caller controls).
- [ ] Test: populated, empty (with + without `emptyHint`), mix of granted+pending, both densities.

## Out of scope

- Scope selection / consent UI (deferred per spec §D — provider's own consent screen handles).
- Search / filter scopes (deferred).
