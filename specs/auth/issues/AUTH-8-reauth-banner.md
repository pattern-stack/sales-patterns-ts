# AUTH-8 — `ReauthBanner` organism

**Owns:** `frontend/src/organisms/ReauthBanner.tsx`, `frontend/src/__tests__/organisms/ReauthBanner.test.tsx`
**Wave:** C (parallelizable with AUTH-7)
**Depends on:** AUTH-1 (`ProviderIcon`), AUTH-3 (types)
**Spec:** `specs/auth/feature-components.md` §A.7 — **the most important component in the spec**

## Goal

App-shell-mounted banner that surfaces broken integrations. v1's biggest UX failure was silent broken integrations — this organism is the tier-2 of the three-tier reauth surface (toast + banner + card-badge per §C.4).

## API

```ts
import type { ProviderRegistryEntry } from "@/features/auth/types";

export interface ReauthBannerProps {
  brokenIntegrations: Array<{
    integrationId: string;
    provider: ProviderRegistryEntry;
    reason?: "invalid_grant" | "revoked" | "scope_changed";
    sinceAt?: string;  // ISO
  }>;
  onReconnect: (integrationId: string) => void;
  onDismiss?: () => void;  // session-scoped dismissal
}
```

## Composition

- `<Card>` with `--status-failed-bg` background tint, hairline red border.
- 1 broken: compact horizontal layout — `ProviderIcon` + reason copy + inline "Reconnect" button.
- 2+ broken: sectioned-list — header "X integrations need attention", then a row per integration.
- `onDismiss` provided → render `<X>` close button; on click, calls `onDismiss` and the parent unmounts. (Component itself does not remember dismissal — that's the parent's concern.)
- Returns `null` when `brokenIntegrations.length === 0`.

## Reason copy mapping

| `reason` | Copy |
|---|---|
| `invalid_grant` | "Your access token expired or was rejected." |
| `revoked` | "Access was revoked from the provider's side." |
| `scope_changed` | "Permissions changed — re-authorize to continue syncing." |
| undefined | "Reconnect to restore syncing." |

## Acceptance

- [ ] Empty `brokenIntegrations` returns `null`.
- [ ] Single-integration layout is visually compact (one row, inline CTA).
- [ ] Multi-integration layout is sectioned with a header count.
- [ ] Reason copy matches the table.
- [ ] Dismiss button only appears when `onDismiss` provided.
- [ ] Reconnect button fires `onReconnect(integrationId)` with the right id.
- [ ] No provider strings — reads everything from `provider` prop on each entry.
- [ ] Test: empty (returns null), single, multi, with/without dismiss, each reason variant.

## Out of scope

- Mounting in app shell (AUTH-12 owns).
- Per-session dismissal persistence (AUTH-12 owns the storage).
- Toast version (AUTH-12 owns toast subscription).
