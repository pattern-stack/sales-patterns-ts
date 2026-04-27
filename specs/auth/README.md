# Auth feature — local spec + issue partition

Parallel-fleet-friendly partition of the OAuth integration lifecycle UI.
Backend not yet built — each issue ships against stub data + empty hook
shells; cutover when backend lands is a wire-shape replacement, not a UI
rewrite.

## Source specs (DO NOT EDIT inline — file separate revision notes)

- [`feature-components.md`](feature-components.md) — 8-component inventory,
  composition, locked decisions §E.1 (`requires_reauth = RED`) + §E.3
  (index page grouped by category). §E.2/4/5 open but non-blocking.
- [`integration-flow-map.md`](integration-flow-map.md) — backend flow,
  status enum, event shape (`IntegrationReauthRequired`), the contract
  the UI binds to.

## Issue partition (12 issues, 4 waves)

```
Wave A — atoms + scaffold (parallelizable, zero deps)
  AUTH-1  ProviderIcon atom
  AUTH-2  ScopeChip atom
  AUTH-3  Feature scaffold — PROVIDER_REGISTRY + types + stub hooks

Wave B — molecules (start when Wave A lands)
  AUTH-4  ConnectionStatusBadge
  AUTH-5  ScopeList
  AUTH-6  ConnectionCard

Wave C — organisms (start when Wave B lands)
  AUTH-7  ConnectionGrid
  AUTH-8  ReauthBanner

Wave D — pages + app-shell wiring (start when Wave C lands)
  AUTH-9   IntegrationsIndexPage
  AUTH-10  IntegrationDetailPage
  AUTH-11  OAuthCallbackPage
  AUTH-12  App-shell mount — ReauthBanner global + reauth-toast subscriber
```

## File-ownership matrix (no two open issues touch the same file)

| Issue | Owns |
|---|---|
| AUTH-1 | `frontend/src/atoms/ProviderIcon.tsx` + test |
| AUTH-2 | `frontend/src/atoms/ScopeChip.tsx` + test |
| AUTH-3 | `frontend/src/features/auth/{index,provider-registry,types}.ts`, `hooks/*` (stubs), `icons/*.svg` |
| AUTH-4 | `frontend/src/molecules/ConnectionStatusBadge.tsx` + test |
| AUTH-5 | `frontend/src/molecules/ScopeList.tsx` + test |
| AUTH-6 | `frontend/src/molecules/ConnectionCard.tsx` + test |
| AUTH-7 | `frontend/src/organisms/ConnectionGrid.tsx` + test |
| AUTH-8 | `frontend/src/organisms/ReauthBanner.tsx` + test |
| AUTH-9 | `frontend/src/features/auth/pages/IntegrationsIndexPage.tsx` + route entry |
| AUTH-10 | `frontend/src/features/auth/pages/IntegrationDetailPage.tsx` + route entry |
| AUTH-11 | `frontend/src/features/auth/pages/OAuthCallbackPage.tsx` + route entry |
| AUTH-12 | `frontend/src/main.tsx` (mount), `frontend/src/features/auth/reauth-shell.tsx` (new) |

## Hard rules (apply to every AUTH-* issue)

- **Atomic architecture.** Atoms compose tokens. Molecules compose atoms.
  Organisms compose molecules + atoms. Pages compose organisms.
  Cross-layer imports are violations. If a JSX block >15 lines is
  conceptually nameable, extract it.
- **Provider strings.** ONLY appear in the registry. No `if (provider === 'salesforce-crm')`
  in any shared component. The registry is the single point of dispatch.
- **Stub-data path.** Hooks return `{ data: STUB_DATA, isLoading: false, error: null }`
  shape. WebSocket subscription is a no-op `useEffect`. Backend cutover
  changes only `frontend/src/features/auth/hooks/*` — no UI rewrite.
- **Status palette.** Reuses existing `StatusVariant` tokens. NO new color
  tokens. `requires_reauth` MUST map to `failed` red (§E.1 locked).
- **Test convention.** Each new component ships with a Vitest test under
  the matching `__tests__` directory. Showcase entry under
  `pages/_showcase/` when applicable.
- **Don't touch backend.** This is a frontend-only feature. Don't modify
  any `src/` (backend) files.

## Cutover plan (when backend lands)

1. Backend ships `IntegrationsModule` HTTP routes returning the
   `IntegrationSummary[]` shape declared in `features/auth/types.ts`.
2. Replace stub hooks in `features/auth/hooks/*` with real
   `useQuery` against the backend routes.
3. Wire WebSocket / SSE / polling for `IntegrationReauthRequired`.
4. UI is unchanged.
