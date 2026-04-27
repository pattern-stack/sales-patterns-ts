# Auth Feature — Component Spec (UI surface for OAuth lifecycle)

**Date:** 2026-04-26
**Pair-spec:** `specs/2026-04-26-integration-auth-flow-map.md` (backend flow / state model)
**Status:** Approved for builder pickup. Decisions §E.1 + §E.3 locked 2026-04-26 PM. §E.2/4/5 remain open but non-blocking.

This doc defines the **minimal set of frontend components** that cover the
OAuth integration lifecycle for dealbrain-v2: connect, see status, reauth,
disconnect. Provider-agnostic by construction — adding a new provider is a
1-file registry entry, not new components.

Backend status enum (the contract this UI binds to):
`connected | requires_reauth | disconnected`. Plus transient client states
`refreshing` and `error`. Plus a backend event `IntegrationReauthRequired`.

---

## A. Component inventory

**Total: 8 components** — 2 atoms (new), 3 molecules, 2 organisms, 1 feature.

### Atoms needed (gaps in current `frontend/src/atoms/`)

The existing atoms cover almost everything (`StatusDot`, `StatusBadge`,
`Chip`, `Card`, `Row`, `KV`, `Timestamp`). Two genuine gaps:

#### A.1 `ProviderIcon` — atom

**Layer:** atom
**File:** `frontend/src/atoms/ProviderIcon.tsx`

```ts
export interface ProviderIconProps {
  provider: string;          // "salesforce-crm", "hubspot-crm", "fathom"
  size?: 16 | 20 | 24 | 32;  // default 20
  monochrome?: boolean;      // if true, force currentColor (chalkboard mode)
  className?: string;
}
```

**Composition:** renders an `<img>` or inline `<svg>` resolved from a
provider registry (see §B). No provider strings inside the component —
the registry lookup keys off the `provider` prop.

**States:** none (purely presentational). Returns `null` if registry
lookup misses (fail-soft; a `<KV>` consumer keeps rendering).

**Why it exists:** every other component in this spec needs to display a
provider mark. Without an atom, each consumer reaches into the registry
and renders an `<img>` — duplication, inconsistent sizing, no central
fallback. ~12L per consumer × 5 consumers = 60L vs. one 25L atom.

#### A.2 `ScopeChip` — atom

**Layer:** atom
**File:** `frontend/src/atoms/ScopeChip.tsx`

```ts
export interface ScopeChipProps {
  label: string;             // "Read accounts", "Read meeting transcripts"
  icon?: LucideIcon;         // optional, e.g. Eye, Pencil, Calendar
  granted?: boolean;         // default true; false = pending consent
  size?: "sm" | "md";
}
```

**Composition:** wraps `Chip` with muted palette by default; ungranted
scopes use the hatched variant (`hatched: true`) — same visual vocabulary
as `timed_out` in `StatusBadge`.

**States:** granted vs. pending-consent.

**Why it exists:** scope display appears in three places (connect-consent
preview, detail page, reauth prompt). One chip atom keeps the visual
language consistent. Inlining = 8L × 3 sites with subtle drift.

---

### Molecules

#### A.3 `ConnectionStatusBadge` — molecule

**Layer:** molecule
**File:** `frontend/src/molecules/ConnectionStatusBadge.tsx`

```ts
export interface ConnectionStatusBadgeProps {
  status: "connected" | "requires_reauth" | "disconnected" | "refreshing" | "error";
  lastRefreshedAt?: string | null;  // ISO; surfaces as tooltip when present
  size?: "sm" | "md" | "lg";
}
```

**Composition:** `StatusBadge` (atom) + tooltip on `Timestamp`. Maps the
auth status enum onto the existing `StatusVariant` palette so the rest of
the system stays one palette:

| Auth status | Reuses palette of |
|---|---|
| `connected` | `completed` (green) |
| `requires_reauth` | `failed` (red) — **deliberate**; broken integrations are unmissable per §11.3 of flow-map |
| `disconnected` | `canceled` (muted) |
| `refreshing` | `running` (pulse dot via `StatusBadge withDot`) |
| `error` | `timed_out` (hatched) — distinguishes transient ops error from `requires_reauth` |

**States it handles:** all five, by design.

**Why it exists:** the mapping table above is the source of truth for "what
color is requires_reauth." Living in one component prevents 5 different
shades of red across the app.

#### A.4 `ConnectionCard` — molecule

**Layer:** molecule
**File:** `frontend/src/molecules/ConnectionCard.tsx`

```ts
export interface ConnectionCardProps {
  provider: ProviderRegistryEntry;   // see §B — name, description, brand info
  integration: IntegrationSummary | null;  // null = not yet connected
  onConnect?: () => void;
  onManage?: () => void;
  onReconnect?: () => void;
}

export interface IntegrationSummary {
  id: string;
  status: "connected" | "requires_reauth" | "disconnected" | "refreshing" | "error";
  externalAccountLabel?: string;     // e.g. "acme.my.salesforce.com" or portal name
  lastRefreshedAt?: string | null;
  scopeCount?: number;
}
```

**Composition:** `Card` + `ProviderIcon` + `ConnectionStatusBadge` + a
single CTA `Button` (primary if disconnected → "Connect", destructive-tinted
if `requires_reauth` → "Reconnect", ghost if connected → "Manage").

**States:** disconnected (no integration row), connected, requires_reauth
(elevated visual treatment — see §C.1), refreshing, error.

**Why it exists:** this is *the* unit. Index page is a grid of these.
Detail page header is one of these. Reauth banner contains one.
Inlining = ~80L per surface × 3 = 240L of subtle drift.

#### A.5 `ScopeList` — molecule

**Layer:** molecule
**File:** `frontend/src/molecules/ScopeList.tsx`

```ts
export interface ScopeListProps {
  scopes: Array<{ key: string; label: string; icon?: LucideIcon; granted?: boolean }>;
  emptyHint?: string;    // "No scopes recorded — reconnect to refresh"
  density?: "compact" | "comfortable";
}
```

**Composition:** flex-wrap of `ScopeChip` atoms. Renders an `EmptyCell`
when `scopes.length === 0`.

**States:** populated, empty, mix of granted+pending (consent preview).

**Why it exists:** scope rendering happens in 3+ places (consent screen,
detail page, reauth diff). One molecule keeps the layout consistent.

---

### Organisms

#### A.6 `ConnectionGrid` — organism

**Layer:** organism
**File:** `frontend/src/organisms/ConnectionGrid.tsx`

```ts
export interface ConnectionGridProps {
  providers: ProviderRegistryEntry[];                    // from registry
  integrationsByProvider: Map<string, IntegrationSummary>;
  onConnect: (provider: string) => void;
  onManage: (integrationId: string) => void;
  onReconnect: (integrationId: string) => void;
  groupBy?: "status" | "category" | "none";              // default "status"
}
```

**Composition:** sectioned grid of `ConnectionCard`. When `groupBy="status"`,
sorts so `requires_reauth` floats to the top (broken first, the most
important thing the user can act on), then `connected`, then
`disconnected`. Empty state: a single `Card` with a "No integrations yet"
hint when the registry is empty (won't happen in practice, but the slot
exists so the page never renders to nothing).

**States:** empty (no providers), some-connected, all-broken (all
requires_reauth — special headline copy).

**Why it exists:** the index page has real composition logic — sort,
group, empty state, header copy that responds to aggregate health. That's
not a molecule.

#### A.7 `ReauthBanner` — organism

**Layer:** organism
**File:** `frontend/src/organisms/ReauthBanner.tsx`

```ts
export interface ReauthBannerProps {
  brokenIntegrations: Array<{
    integrationId: string;
    provider: ProviderRegistryEntry;
    reason?: "invalid_grant" | "revoked" | "scope_changed";
    sinceAt?: string;
  }>;
  onReconnect: (integrationId: string) => void;
  onDismiss?: () => void;
}
```

**Composition:** `Card` with `--status-failed-bg` background tint,
horizontally lays out `ProviderIcon` + reason copy + inline "Reconnect"
button per integration. Compact when 1 integration, sectioned-list when 2+.

**States:** single-broken, multi-broken, dismissed (returns `null`).

**Why it exists:** this is the **most important component in the spec.**
v1's biggest UX failure was silent broken integrations. The banner mounts
in the app shell (read from a global store/query) so it appears on *every*
page when something is broken. One organism, one decision point — make
broken integrations unmissable.

---

### Feature

#### A.8 `AuthFeature` (the page-level composition)

**Layer:** feature
**File:** `frontend/src/features/auth/index.ts` (barrel) + `AuthFeature.tsx`

This isn't a single component — it's the feature folder that exports the
three page entry points (`<IntegrationsIndexPage>`,
`<IntegrationDetailPage>`, `<OAuthCallbackPage>`) and owns:

- The provider registry import (see §B)
- React Query hooks: `useIntegrations()`, `useIntegration(id)`,
  `useConnectFlow(provider)`, `useReconnect(id)`, `useDisconnect(id)`
- WebSocket / event subscription for `IntegrationReauthRequired` →
  invalidates the integrations query so `ReauthBanner` updates without a
  refresh

**Why it exists:** this is the only place provider-specific knowledge
*could* leak (the registry) — bottling it in the feature prevents that
from spreading. Pages elsewhere import `<ReauthBanner>` from this feature.

---

## B. Provider abstraction

### B.1 Iconography — single `ProviderIcon` reading a registry

**Decision:** one `ProviderIcon` atom, fed by a TypeScript registry.

```ts
// frontend/src/features/auth/provider-registry.ts
import salesforceLogo from "./icons/salesforce.svg";
import hubspotLogo from "./icons/hubspot.svg";

export interface ProviderRegistryEntry {
  key: string;                  // matches backend integration.provider
  name: string;                 // "Salesforce", "HubSpot"
  description: string;          // one-line value prop
  iconUrl: string;              // resolved at build time (Vite asset import)
  iconMonochromeUrl?: string;   // optional alt for chalkboard mode
  category: "crm" | "transcripts" | "comms" | "docs";
  scopes: Array<{ key: string; label: string; icon?: LucideIcon }>;  // requested at consent
  docsUrl?: string;
  authMethod: "oauth2" | "api_key" | "connected_app";
}

export const PROVIDER_REGISTRY: Record<string, ProviderRegistryEntry> = {
  "salesforce-crm": { /* ... */ },
  "hubspot-crm":    { /* ... */ },
};
```

**Why a registry, not per-provider components:** matches the backend's
`AuthStrategyRegistry` shape exactly. Adding Fathom = one entry in this
file + one SVG. v1 had ~7 provider components and 7 connect modals; we
will not.

**Why TS not JSON/YAML:** scopes carry `LucideIcon` references and
icon URLs are Vite asset imports — both need TS.

### B.2 Scope/permission icons — Lucide, mapped per scope at registry time

**Decision:** scopes get a `LucideIcon` reference assigned in the registry,
not derived from the scope string. `ScopeChip` just renders what it's given.

Rationale: scope strings are provider-specific (`refresh_token offline_access`
vs. `crm.objects.contacts.read`). Mapping inside the chip would force the
chip to know about providers — broken abstraction. The registry author
makes the call once.

Standard mappings to use as starting palette:
- `Eye` — read scopes
- `Pencil` — write scopes
- `Calendar` — calendar/meeting scopes
- `MessageSquare` — comms scopes
- `Database` — bulk/data scopes
- `RefreshCw` — `offline_access` / refresh-token grants

### B.3 Brand color — keep chalkboard palette, no per-provider accents

**Decision:** components use the existing chalkboard token system. Provider
brand color appears **only** in the icon itself (the SVG). All chrome
(card borders, text, status badges) stays in the dealbrain palette.

Why: per-provider accents fight the design system. Vercel and Linear both
do this — the logo carries the brand, the chrome stays neutral. v1's
status colors were also neutralized (good v1 instinct, worth keeping).

The `monochrome` prop on `ProviderIcon` exists for cases where the
chalkboard contrast against a colored logo is bad (e.g. inside a
destructive-tinted reauth chip) — flips the icon to `currentColor`.

---

## C. Page-level layouts

### C.1 `/settings/integrations` — index page

```
┌─────────────────────────────────────────────────────────────────┐
│  [ReauthBanner — full width, only when brokenIntegrations.size>0]│
├─────────────────────────────────────────────────────────────────┤
│  Page header                                                     │
│    "Integrations"  (T.fz.xxl serif)                              │
│    "Connect your CRM, calendar, and meeting tools." (muted)      │
├─────────────────────────────────────────────────────────────────┤
│  ConnectionGrid groupBy="status"                                 │
│                                                                  │
│  ⚠ Action required (1)                                           │
│    [ConnectionCard — HubSpot, requires_reauth]                   │
│                                                                  │
│  ✓ Connected (1)                                                 │
│    [ConnectionCard — Salesforce, connected]                      │
│                                                                  │
│  ○ Available (3)                                                 │
│    [ConnectionCard — Fathom]  [ConnectionCard — Gmail]  [...]    │
└─────────────────────────────────────────────────────────────────┘
```

3-column grid at ≥1024px, 2-col at ≥640px, 1-col below. Cards are
~280×140 — same `Card` atom, no new sizing tokens.

### C.2 `/settings/integrations/[provider]` — detail / manage page

```
┌─────────────────────────────────────────────────────────────────┐
│  ← Integrations                                                  │
│                                                                  │
│  [ConnectionCard variant="hero" — full-width version]            │
│    Larger ProviderIcon (32px), stacked status, inline metadata   │
├─────────────────────────────────────────────────────────────────┤
│  Card "Permissions"                                              │
│    [ScopeList — comfortable density]                             │
├─────────────────────────────────────────────────────────────────┤
│  Card "Connection details"                                       │
│    KV  Account            acme.my.salesforce.com                 │
│    KV  Connected by       doug@findtempo.co                      │
│    KV  Connected at       2026-04-20 14:32                       │
│    KV  Last refreshed     2 minutes ago                          │
│    KV  Auth method        OAuth 2.0                              │
├─────────────────────────────────────────────────────────────────┤
│  Card "Danger zone"                                              │
│    [Disconnect button — destructive ghost]                       │
└─────────────────────────────────────────────────────────────────┘
```

Reuses `KV` atom for the metadata table — no new component. The "hero
variant" of `ConnectionCard` is a `size="lg"` prop that bumps icon size
and switches to vertical CTA layout — *not* a separate component.

### C.3 `/auth/callback/[provider]` — OAuth handshake landing

Three states, single page, transitions in-place (no navigation flicker):

```
PENDING:
  Centered Card, max-w-md
  ProviderIcon (32, with subtle pulse animation)
  H2 "Connecting to Salesforce…"
  Body small "Exchanging credentials, this takes a few seconds."

SUCCESS (auto-redirect to /settings/integrations after 1.5s):
  ProviderIcon (32)
  StatusDot variant="completed"
  H2 "Salesforce connected"
  Body "Redirecting to your integrations…"

ERROR:
  ProviderIcon (32, monochrome)
  StatusDot variant="failed"
  H2 "Connection failed"
  Body small (red) — error message from query string (`?error=…`)
  Two buttons: [Try again] [Back to integrations]
```

All three reuse `Card` + `ProviderIcon` + `StatusDot` + plain text.
**No new component** — this page is straight composition.

### C.4 Reauth surface hierarchy (the most important question)

**Decision: tiered, all three.** Broken integrations need to be
unmissable; that's the v1-fix mandate.

| Surface | Where | When it shows |
|---|---|---|
| **Toast** (using existing toast primitive) | App-shell event listener | The instant a `IntegrationReauthRequired` event arrives — once per session per integration |
| **Banner** (`ReauthBanner`) | Top of every page in app-shell layout | While any integration is `requires_reauth` |
| **Card-level badge** (`ConnectionStatusBadge`) | Inside `ConnectionCard` | Always reflects current status |

The toast is transient (notice). The banner is persistent (action
required, dismissible per-session — comes back next session if still
broken). The card badge is the source of truth.

---

## D. Out of scope (deliberately deferred from v1)

- **Provider-mapping tables** (Slack channel ↔ user, Notion DB ↔ entity,
  Calendar ↔ deal). v1 had `SlackMappingsTable`, `NotionMappingsTable`,
  `AddChannelMappingModal`, `AddNotionPageMappingModal`,
  `ConfirmUnlinkChannelModal`, `ConfirmUnlinkPageModal`,
  `NotionPageMappings`, `SearchablePopoverPicker`,
  `SlackChannelMappings` — **none of this ships in MVP.** Mappings are a
  post-OAuth configuration concern; coupling them to auth bloated v1's
  surface to ~17 files. We ship the auth lifecycle and add mapping
  features in a separate feature folder later.
- **MCP connection flows.** v1 had `McpConnectionCard`, `McpSetupModal`.
  MCP is its own feature folder when we get there.
- **API-key fallback UIs.** v1's `apiKeyFallback` paths (Gong) are
  per-provider quirks — defer until a real API-key provider lands.
- **Connect-time consent preview** (the "this app will be able to…"
  GitHub-style screen *before* redirect to the provider). The provider's
  own consent screen covers this for OAuth2; we'd only need our own if
  the user has a choice of scopes pre-consent. Add later if a provider
  needs it (Notion's selective-page granting comes to mind).
- **Per-user vs. per-org auth scoping UI** (`auth_level`). Backend tracks
  it; UI doesn't expose it until we have org-level providers (Slack
  workspace, HubSpot portal as workspace).
- **Token revocation audit log.** Backend has `last_refreshed_at` and
  `revision`; surfacing the full history is a future detail-page tab.

---

## E. Decisions

### §E.1 — `requires_reauth` color: **RED** ✅ LOCKED 2026-04-26
Maps to the existing `failed` token in `atoms/tokens.ts`. Rationale: amber says "warning, still working"; red says "broken, fix me." A `requires_reauth` integration *is broken* — sync jobs are throwing, the user's data is going stale. The visual should match the operational state. v1's biggest UX failure was silent broken integrations; this color choice reinforces the three-tier unmissable-broken design.

### §E.3 — Index page grouping: **BY CATEGORY** ✅ LOCKED 2026-04-26
Sectioned by `category` from `PROVIDER_REGISTRY` (CRM / Email / Calendar / Transcripts / Comms) in canonical order. Within each category section, sort: `requires_reauth` first, `connected` next, `disconnected`/unconnected last.

**Rationale:** with email + calendar providers landing same-day and the trajectory being "expand providers as fast as possible," status-grouped layouts thrash as cards reorder on every break/heal. Category-first gives users stable scanning ("Email lives in row 2") that scales to 8+ providers without disorientation. Status visibility is preserved by the **three-tier reauth surface** (toast + app-shell `ReauthBanner` + per-card `ConnectionStatusBadge`) — broken-state visibility is an app-shell concern, not a page-layout concern. The within-section status sort keeps broken cards prominent inside their stable category home.

This ripples into `ConnectionGrid` props: `groupBy?: "category"` becomes the default; `"status"` and `"none"` stay as escape hatches but the index page uses `"category"`.

### §E.2 — Banner persistence (open, non-blocking)
Builder can ship with **dismissible per-session** as a sensible default (banner returns on next session if still broken). Alternative is non-dismissible (Vercel-style "harsh but unmissable"). Revisit if real-use feedback shows users tuning it out.

### §E.4 — Detail page route vs. drawer (open, non-blocking)
Spec assumes dedicated route (`/settings/integrations/[provider]`). Lean toward route for bookmarkability + disconnect-confirm flow needing space. Drawer pattern is available via `CorrelationTraceDrawerMount` if we change minds.

### §E.5 — Provider icons format (open, non-blocking)
Spec assumes per-asset Vite imports. Sprite is one HTTP request and easier to monochrome but adds build complexity. With ≤10 providers in foreseeable horizon, Vite imports are fine. Revisit at 15+.

---

## Summary of architectural calls (for the record)

- **8 components total**, leaning hard on existing atoms (`Card`, `Chip`,
  `StatusDot`, `StatusBadge`, `KV`, `Row`, `Timestamp`).
- **2 new atoms** (`ProviderIcon`, `ScopeChip`) — both are missing
  primitives, not duplicates.
- **Status palette reused** (no new color tokens). `requires_reauth`
  borrows `failed`'s red on purpose.
- **One registry, one shape** (mirrors backend `AuthStrategyRegistry`).
  No provider strings inside shared components — ever.
- **Three-tier reauth surface** (toast + banner + card-badge) — the
  v1-fix mandate operationalized.
- **Mappings, MCP, api-key fallback explicitly deferred** — v1's
  surface-area mistake not repeated.
