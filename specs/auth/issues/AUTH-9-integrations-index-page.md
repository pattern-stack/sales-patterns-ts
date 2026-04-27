# AUTH-9 — `IntegrationsIndexPage`

**Owns:** `frontend/src/features/auth/pages/IntegrationsIndexPage.tsx`, `frontend/src/features/auth/index.ts` (extend export), route registration in `frontend/src/app/routes.tsx`
**Wave:** D (depends on Wave C)
**Depends on:** AUTH-7 (`ConnectionGrid`), AUTH-3 (registry + hooks)
**Spec:** `specs/auth/feature-components.md` §C.1

## Goal

Page composition for `/settings/integrations`. Header + ConnectionGrid (default `groupBy="category"`). Reads data from stub hooks; renders correctly even with no live backend.

## Composition

```
[Page header — title + subtitle, no horizontal rule, left-aligned serif]
  Title: "Integrations"
  Subtitle: "Connect your CRM, calendar, and meeting tools."

[ConnectionGrid groupBy="category"]
  providers={Object.values(PROVIDER_REGISTRY)}
  integrationsByProvider={Map from useIntegrations() data}
```

## Composition rules

- Use the existing `PageHeader` molecule if it exists (DESIGN-5/#67 plans to add it). If not yet shipped, inline a 5-line equivalent — DON'T create a new `PageHeader` here (that conflicts with DESIGN-5).
- Page reads `useIntegrations()` from `features/auth/hooks` (stub data per AUTH-3).
- Build the `Map<string, IntegrationSummary>` keyed by `provider` from the hook's data. Memoize with `useMemo`.
- Wire CTAs:
  - `onConnect(provider)` → navigates to `/auth/oauth/start?provider={provider}` (placeholder — backend will own this redirect).
  - `onManage(id)` → navigates to `/settings/integrations/{id}`.
  - `onReconnect(id)` → calls `useReconnect()` mutation.

## Acceptance

- [ ] Page renders in stub mode (no backend).
- [ ] Route `/settings/integrations` registered in `app/routes.tsx`.
- [ ] Header is left-aligned, no centered HR (consistent with DESIGN-5).
- [ ] Empty state (no providers in registry — practically impossible) renders without crashing.
- [ ] No new molecules/atoms — composition only.
- [ ] Test: renders against stub data, all 3 CTAs wire to the right handlers.

## Out of scope

- Detail page (AUTH-10).
- ReauthBanner mounting (AUTH-12).
