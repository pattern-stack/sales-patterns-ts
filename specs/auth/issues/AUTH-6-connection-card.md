# AUTH-6 — `ConnectionCard` molecule

**Owns:** `frontend/src/molecules/ConnectionCard.tsx`, `frontend/src/__tests__/molecules/ConnectionCard.test.tsx`, `frontend/src/molecules/index.ts`
**Wave:** B (parallelizable with AUTH-4, AUTH-5)
**Depends on:** AUTH-1 (`ProviderIcon`), AUTH-4 (`ConnectionStatusBadge`), AUTH-3 (`ProviderRegistryEntry`, `IntegrationSummary`)
**Spec:** `specs/auth/feature-components.md` §A.4

## Goal

The unit of the index page and the header of the detail page. One card = one (provider, integration?) pair. CTA changes by status.

## API

```ts
import type { ProviderRegistryEntry, IntegrationSummary } from "@/features/auth/types";

export interface ConnectionCardProps {
  provider: ProviderRegistryEntry;
  integration: IntegrationSummary | null;  // null = not yet connected
  size?: "md" | "lg";                       // "lg" is the detail-page hero variant
  onConnect?: () => void;
  onManage?: () => void;
  onReconnect?: () => void;
}
```

## Composition

Uses `<Card>` atom + `<ProviderIcon>` + `<ConnectionStatusBadge>` (when integration exists) + a single CTA button.

CTA logic:
- `integration === null` → Primary "Connect" → calls `onConnect`.
- `integration.status === "requires_reauth"` → destructive-tinted "Reconnect" → calls `onReconnect`.
- `integration.status === "connected"` → Ghost "Manage" → calls `onManage`.
- Other states (`refreshing`, `error`, `disconnected`): show the badge but disable the CTA (or hide it).

`size="lg"`: bumps `ProviderIcon` size to 32, switches CTA to vertical layout, allows for extra metadata (`externalAccountLabel`, `lastRefreshedAt` shown inline). Used by the detail page hero.

## Acceptance

- [ ] All 5 status variants render correctly.
- [ ] CTA wiring matches the table above (verify via test that the right callback fires).
- [ ] `size="lg"` renders a visibly larger card with vertical CTA placement.
- [ ] `requires_reauth` cards have an elevated visual treatment (per spec §A.4 / §C.1) — e.g. red left-border or red-tinted card background. Use `--status-failed-bg` token.
- [ ] No provider strings in the component — reads everything from the `provider` prop.
- [ ] Test: each status × size matrix, CTA fires correct callback, null-integration rendered as Connect.

## Out of scope

- Disconnect flow (AUTH-10 detail page handles).
- Inline scope preview (detail page handles via `ScopeList`).
