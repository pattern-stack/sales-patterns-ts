# AUTH-14 — Source quality provider/adapter SVGs

**Owns:**
- `frontend/src/features/auth/icons/<slug>.svg` (replace placeholder rectangles)
- `frontend/src/features/auth/icons/adapters/<slug>.svg` (NEW dir for multi-adapter providers)

**Wave:** post-foundation
**Depends on:** none (pure assets)
**Spec:** `specs/auth/iconography-system.md` §"Sourcing quality SVGs"

## Goal

Replace the labeled-rectangle placeholder SVGs (`salesforce.svg`, `hubspot.svg`)
with brand-quality marks, and seed the adapters directory for foreseeable
multi-adapter providers.

## Required assets

**Provider marks** (company badge — used by `ProviderIcon`):

```
frontend/src/features/auth/icons/
├── salesforce.svg          (replace placeholder)
├── hubspot.svg             (replace placeholder)
├── google.svg              (NEW — the "G" badge)
├── microsoft.svg           (NEW — four-square mark)
├── slack.svg               (NEW)
├── notion.svg              (NEW)
└── fathom.svg              (NEW)
```

**Adapter marks** (specific-service icon — used by future `AdapterIcon`):

```
frontend/src/features/auth/icons/adapters/
├── gmail.svg               (Google Gmail envelope)
├── google-calendar.svg     (colored grid)
├── google-drive.svg        (triangle prism)
├── outlook.svg             (Microsoft Outlook)
├── teams.svg               (Microsoft Teams)
└── (Salesforce / HubSpot / Slack / Notion / Fathom are single-adapter
    providers — no separate adapter icon needed; AdapterIcon falls through
    to ProviderIcon)
```

**Monochrome variants** (for chalkboard theme + small contexts):

Each SVG above also gets a `<slug>-mono.svg` sibling using `currentColor`.
Consumers reference it via `iconMonochromeUrl` in the registry entry.

## Sourcing rules

Approved sources (MIT or brand-press-kit only):

- **Simple Icons** (https://simpleicons.org) — primary. MIT, single-color
  base (we tint via brand-color CSS var), 3500+ brand marks.
- **Brand press kits** — when Simple Icons doesn't have the right variant
  (Google's two-tone "G", Gmail's color envelope, Microsoft's four-square).
  Pull from the brand's official assets page.

Each SVG MUST:
- Have viewBox `0 0 64 64` (uniform sizing across the registry).
- Carry a 1-line provenance comment at the top:
  `<!-- source: simpleicons / 2026-04-26 / MIT — slug -->`
  or
  `<!-- source: <brand>.com/press-kit / 2026-04-26 / fair-use -->`
- Be flattened (no `<style>` blocks, no inline `xmlns:` declarations beyond
  what svgo wouldn't strip).
- Pass `npx svgo` cleanly (run before commit).

## Acceptance

- [ ] All 7 provider SVGs present with valid provenance comments.
- [ ] All 5 adapter SVGs present with valid provenance comments.
- [ ] Each SVG also has a `-mono.svg` monochrome variant.
- [ ] `PROVIDER_REGISTRY` entries reference the new icon files.
- [ ] Visually verify against `_showcase` "AUTH · ProviderIcon" section.
- [ ] No commit contains an AI-generated brand mark or a Wikipedia-sourced
      logo (license risk).

## Out of scope

- AdapterIcon atom (AUTH-15).
- Registry type extension (AUTH-16).
- Sprite sheet (deferred per spec §E.5).
