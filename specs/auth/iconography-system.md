# Iconography system — 3-tier (Domain · Provider · Adapter)

**Date:** 2026-04-26
**Status:** Spec addendum to `feature-components.md`. AUTH-1 (`ProviderIcon`)
shipped a single-tier registry-driven icon. This doc defines the three tiers
the auth + adjacent features actually need.

## The three tiers

```
Domain         Provider          Adapter
(category)     (company/brand)   (specific service from a provider)
─────────      ──────────────    ─────────────────────────────────
Mail           Google            Gmail        (G + Mail mark)
Calendar       Google            Google Cal   (G + Calendar mark)
Transcript     Fathom            (single — adapter = provider)
CRM            Salesforce        (single — adapter = provider)
CRM            HubSpot           (single — adapter = provider)
Comms          Slack             Slack
Comms          Microsoft         Teams        (Microsoft + Teams)
Docs           Google            Google Docs  (G + Docs)
Docs           Notion            Notion
```

**The rule:** when a provider exposes multiple services we sync from
(Google → Gmail + Calendar + Drive; Microsoft → Outlook + Teams + OneDrive),
the **Adapter** mark is what users actually recognize as the integration.
Showing a bare "G" is ambiguous. Showing "Gmail" or "Calendar" is unambiguous.

## Surface for each tier

### `<DomainIcon domain={"crm" | "mail" | "calendar" | "transcript" | "comms" | "docs"} size?={...} />`

**Layer:** atom.
**Source:** Lucide. Maps each domain to a single Lucide icon:
- `crm` → `Briefcase`
- `mail` → `Mail`
- `calendar` → `Calendar`
- `transcript` → `Mic` (or `FileAudio`)
- `comms` → `MessageSquare`
- `docs` → `FileText`

**Use cases:** category headers in `ConnectionGrid`, scope category labels,
filter pills.

### `<ProviderIcon provider={...} size?={...} monochrome?={...} />`

**Layer:** atom (already exists — AUTH-1).
**Source:** brand SVGs in `frontend/src/features/auth/icons/<provider>.svg`.
**Behavior:** unchanged from AUTH-1. The "G" mark for Google, "MS" for
Microsoft, etc. — the company badge.

**Use cases:** small metadata slots (e.g. a list filter "Google integrations",
sidebar mentions), or as a fallback when no Adapter icon exists.

### `<AdapterIcon adapter={...} size?={...} />` (NEW — needs AUTH-13)

**Layer:** atom.
**Source:** brand SVGs in `frontend/src/features/auth/icons/adapters/<adapter>.svg`.
**Behavior:** like ProviderIcon but keyed by **adapter** (the specific service)
not the provider. Falls back to `<ProviderIcon>` when the registry entry has
no separate adapter icon (e.g. Salesforce is its own adapter; HubSpot is its
own adapter; no separate sub-mark needed).

**Composition:** `<AdapterIcon>` may render a composite:
- Plain adapter icon when the adapter has its own recognizable mark
  (Gmail's red envelope, Calendar's colored grid).
- Stacked: small Provider mark + adapter mark (Microsoft Teams = MS badge
  with Teams overlay) — only when the adapter mark alone is ambiguous.

**Use cases:** the ConnectionCard hero icon, the OAuthCallbackPage icon,
detail page header. **This is the icon the user actually sees most.**

## Registry contract update

`ProviderRegistryEntry` extends with adapter info:

```ts
export type IntegrationDomain =
  | "crm" | "mail" | "calendar" | "transcript" | "comms" | "docs";

export interface ProviderRegistryEntry {
  key: string;              // "google-gmail", "salesforce-crm", "hubspot-crm"
  name: string;             // user-facing: "Gmail", "Salesforce", "HubSpot"
  description: string;
  domain: IntegrationDomain;          // NEW — drives DomainIcon + grouping
  provider: string;                   // NEW — "google" | "microsoft" | "salesforce" | …
  iconUrl: string;                    // existing — the Adapter icon (or Provider when same)
  iconMonochromeUrl?: string;
  category: IntegrationDomain;        // DEPRECATE — alias for `domain` for now;
                                      // CATEGORY_ORDER + ConnectionGrid sections drive off `domain`
  scopes: ProviderRegistryScope[];
  docsUrl?: string;
  authMethod: "oauth2" | "api_key" | "connected_app";
}
```

**`provider` field naming** — slug for the company, NOT the adapter. So
`google-gmail.provider === "google"`, `google-calendar.provider === "google"`,
`salesforce-crm.provider === "salesforce"`. ProviderIcon resolves on this.

`key` stays the adapter slug (`google-gmail`, `google-calendar`,
`salesforce-crm`, `hubspot-crm`). AdapterIcon resolves on this.

## Migration plan

1. **AUTH-13** — Add `DomainIcon` atom (Lucide-backed, no SVG sourcing).
   Update `ConnectionGrid` section headers to render `<DomainIcon>` next to
   the section label.
2. **AUTH-14** — Source quality SVGs for the 6 domain providers in
   foreseeable scope: Salesforce, HubSpot, Google (Gmail, Calendar),
   Microsoft (Outlook, Teams), Slack, Notion, Fathom. Replace the labeled-
   rectangle placeholders. Each SVG: 64x64 viewBox, monochrome variant
   where the mark works in single-color, brand-color color variant.
3. **AUTH-15** — Add `AdapterIcon` atom that composes ProviderIcon for the
   single-mark case and renders the adapter SVG for the multi-adapter case.
   Update `ConnectionCard`, `IntegrationDetailPage` hero, `OAuthCallbackPage`
   to use AdapterIcon instead of ProviderIcon.
4. **AUTH-16** — Migrate `ProviderRegistryEntry` to add `domain` + `provider`
   fields; update `CATEGORY_ORDER` consumer + ConnectionGrid sort.

## Sourcing quality SVGs

Approved sources:
- **Simple Icons** (https://simpleicons.org) — MIT licensed, 3500+ brand
  marks. Provides single-color SVG; we use brand-color via CSS variable.
  Covers Salesforce, HubSpot, Google, Gmail, Microsoft, Slack, Notion.
- **Brand-provided assets** — when Simple Icons doesn't have the right
  variant (e.g. Google's two-tone "G", Gmail's color envelope), pull from
  the brand's official press kit. Strip ICC profiles + flatten paths.
- **Lucide** for domain icons (already in deps).

DO NOT use:
- Wikipedia SVGs (often have non-commercial restrictions).
- Random "logo packs" from npm.
- AI-generated brand marks.

Each SVG checked into `frontend/src/features/auth/icons/<provider>.svg` (or
`adapters/<adapter>.svg`) needs a 1-line provenance comment at the top:
`<!-- source: simpleicons/2026-04-26, MIT — see https://simpleicons.org/icons/<slug> -->`

## Out of scope

- Sprite sheet (deferred per `feature-components.md` §E.5; revisit at 15+ providers).
- Dynamic icon loading from a CDN.
- User-uploaded custom icons (per-org branding).
