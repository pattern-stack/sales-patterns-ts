# AUTH-11 — `OAuthCallbackPage`

**Owns:** `frontend/src/features/auth/pages/OAuthCallbackPage.tsx`, route registration in `frontend/src/app/routes.tsx`
**Wave:** D (parallelizable with AUTH-9, AUTH-10)
**Depends on:** AUTH-1 (`ProviderIcon`), AUTH-3 (registry)
**Spec:** `specs/auth/feature-components.md` §C.3

## Goal

OAuth handshake landing page at `/auth/callback/[provider]`. Three states (`pending` / `success` / `error`), single page, no navigation flicker between states.

## Composition

Centered `<Card>` (max-w-md), three state variants:

### PENDING
```
ProviderIcon (32, with subtle pulse animation — Tailwind `animate-pulse`)
H2 "Connecting to {provider.name}…"
Body small "Exchanging credentials, this takes a few seconds."
```

### SUCCESS (auto-redirect to `/settings/integrations` after 1.5s)
```
ProviderIcon (32)
StatusDot variant="completed"
H2 "{provider.name} connected"
Body "Redirecting to your integrations…"
```

### ERROR
```
ProviderIcon (32, monochrome)
StatusDot variant="failed"
H2 "Connection failed"
Body small (red) — error message from query string `?error={message}`
[Button] "Try again" → navigates back to /auth/oauth/start?provider={provider}
[Button] "Back to integrations" → navigates to /settings/integrations
```

## State derivation

URL: `/auth/callback/{provider}?status=pending|success|error&error={msg}`

- `status` query param drives the variant.
- Backend will eventually own the redirect — for now, the page reads `status` from URL.
- `provider` route param resolves via `PROVIDER_REGISTRY[provider]` — if missing, render the ERROR variant with "Unknown provider" message.

## Acceptance

- [ ] Route `/auth/callback/:provider` registered.
- [ ] All 3 states render (drive via query string in test/dev).
- [ ] SUCCESS auto-redirects after 1.5s using `useEffect` + `setTimeout` (cleanup on unmount).
- [ ] ERROR: error message comes from `?error=` query string, sanitized.
- [ ] No new components — pure composition of `Card` + `ProviderIcon` + `StatusDot` + buttons.
- [ ] Unknown provider falls back to ERROR variant.
- [ ] Test: each state, redirect timer fires + cancels, unknown provider.

## Out of scope

- Real OAuth handshake — backend owns. This page just reads the result.
- Provider-specific consent preview (spec §D — deferred).
