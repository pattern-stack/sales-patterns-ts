# AUTH-12 — App-shell mount: `ReauthBanner` global + reauth-toast subscriber

**Owns:**
- `frontend/src/main.tsx` (mount point — small edit)
- `frontend/src/features/auth/reauth-shell.tsx` (NEW — the mount component)
- `frontend/src/features/auth/__tests__/reauth-shell.test.tsx`

**Wave:** D (parallelizable with AUTH-9/10/11; the only out-of-feature edit is `main.tsx`)
**Depends on:** AUTH-8 (`ReauthBanner`), AUTH-3 (`useIntegrations`, `useReauthEvents`)
**Spec:** `specs/auth/feature-components.md` §C.4 (three-tier reauth surface)

## Goal

The "broken integrations are unmissable" mandate operationalized. `<ReauthShell>` mounts in `main.tsx` above the route outlet so it appears on every page. It owns:

1. **Banner** — when any integration is `requires_reauth`, render `<ReauthBanner>`.
2. **Toast** — listen for `IntegrationReauthRequired` events; fire one transient toast per session per integration.
3. **Per-session dismiss memory** — when the user dismisses the banner, remember it for the session (sessionStorage). Banner returns next session if still broken.

## Component contract (`reauth-shell.tsx`)

```tsx
export function ReauthShell({ children }: { children: React.ReactNode }) {
  const { data: integrations } = useIntegrations();
  const broken = useMemo(
    () => (integrations ?? []).filter(i => i.status === "requires_reauth"),
    [integrations],
  );
  const [dismissed, setDismissed] = useSessionDismiss();
  const reconnect = useReconnect();

  useReauthEvents((event) => {
    // toast.error(`${PROVIDER_REGISTRY[event.provider].name} needs to reconnect`)
    // (toast lib TBD — use sonner/react-hot-toast or whatever the project standardizes on; if none yet, console.warn + TODO)
  }, { enabled: true });

  return (
    <>
      {!dismissed && broken.length > 0 && (
        <ReauthBanner
          brokenIntegrations={broken.map(i => ({
            integrationId: i.id,
            provider: PROVIDER_REGISTRY[i.provider],
            reason: i.reason,  // if surfaced on stub
            sinceAt: i.lastRefreshedAt ?? undefined,
          }))}
          onReconnect={(id) => reconnect.mutate(id)}
          onDismiss={() => setDismissed(true)}
        />
      )}
      {children}
    </>
  );
}
```

## Edit to `main.tsx`

Wrap the existing route outlet / app root with `<ReauthShell>`. Single import, single component wrap. ~3 lines changed total.

If TopBar (DESIGN-7 / #69) is in flight: coordinate placement — `<ReauthShell>` lives BELOW `<TopBar>` and ABOVE the route outlet. Document the order in a comment. If DESIGN-7 hasn't merged, place `<ReauthShell>` at whatever the current top-of-routes equivalent is.

## Session-dismiss memory

Use a tiny `useSessionDismiss()` hook in this file (don't make it a global utility yet — single consumer). Backed by `sessionStorage.getItem('auth.reauth-banner.dismissed')` returning `"1" | null`. Hook returns `[dismissed: boolean, setDismissed: (v: boolean) => void]`.

## Acceptance

- [ ] `<ReauthShell>` mounted in `main.tsx`; visible on every route.
- [ ] When `useIntegrations()` returns empty broken list → no banner, no toast.
- [ ] When stub data has 1 broken → banner appears.
- [ ] Dismiss button hides banner for session (sessionStorage check).
- [ ] Reauth event subscription runs (use `enabled: true` flag from AUTH-3).
- [ ] No provider strings outside the registry lookup.
- [ ] Test: with broken integrations renders banner; without, returns null; dismiss writes to sessionStorage.

## Out of scope

- Toast library selection — if none exists in the project, leave a `console.warn` + TODO and file follow-up. Don't pull in a new dep without alignment.
- Server-Sent Events / WebSocket plumbing — that's the cutover when backend lands.
