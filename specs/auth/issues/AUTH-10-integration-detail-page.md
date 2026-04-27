# AUTH-10 — `IntegrationDetailPage`

**Owns:** `frontend/src/features/auth/pages/IntegrationDetailPage.tsx`, route registration in `frontend/src/app/routes.tsx`
**Wave:** D (parallelizable with AUTH-9, AUTH-11)
**Depends on:** AUTH-6 (`ConnectionCard size="lg"`), AUTH-5 (`ScopeList`), AUTH-3 (hooks)
**Spec:** `specs/auth/feature-components.md` §C.2

## Goal

Per-integration manage page at `/settings/integrations/[id]`. Hero card + permissions + connection details + danger zone (disconnect).

## Composition

```
[Back link → /settings/integrations]

[ConnectionCard size="lg"] (full-width hero)

[Card "Permissions"]
  [ScopeList density="comfortable"]

[Card "Connection details"]
  KV  Account            {externalAccountLabel}
  KV  Connected by       {connectedByEmail}
  KV  Connected at       {connectedAt formatted}
  KV  Last refreshed     {Timestamp relative}
  KV  Auth method        {OAuth 2.0 | API Key | Connected App}

[Card "Danger zone"]
  Button (destructive ghost) "Disconnect"
```

## Composition rules

- Reads `useIntegration(id)` (single-integration hook from AUTH-3).
- All metadata rows use the existing `<KV>` atom — no new components.
- Disconnect button: confirmation prompt (use `window.confirm` for now; replace with proper dialog when one exists). On confirm, calls `useDisconnect(id).mutate()`.
- Loading state: skeleton or `<EmptyCell>` — keep it simple.
- 404: integration not found → render a `<Card>` with "Integration not found" + back link.

## Acceptance

- [ ] Route `/settings/integrations/:id` registered.
- [ ] Hero card uses `size="lg"` variant of `ConnectionCard`.
- [ ] All 5 KV rows render with stub data.
- [ ] Disconnect button calls confirm + mutation.
- [ ] No new components.
- [ ] Test: renders for each status (`connected`, `requires_reauth`, etc.) — different CTAs surface in the hero, danger zone always present.

## Out of scope

- Mappings configuration (deferred per spec §D).
- Token revocation audit log (deferred per spec §D).
- Per-user vs. per-org auth scoping UI (deferred).
