---
name: hubspot
description: Query HubSpot objects (deals, companies, contacts) and inspect OAuth token metadata in the connected sales-patterns sandbox via the app's HubSpotAuthStrategy + encrypted integration row. Use when smoke-testing the Gate-1 auth extraction, inspecting HubSpot sandbox data, verifying OAuth refresh behavior, or debugging the HubSpot adapter. Trigger words: "HubSpot", "HS deal", "hubspot portal", "refresh my HubSpot token", "list hubspot deals/companies/contacts".
allowed-tools: Bash, Read
---

# HubSpot CLI

## Purpose

Mirror of the `sfdc` skill for HubSpot. Boots the Nest app context, resolves the connected `hubspot-crm` integration, and hits HubSpot's CRM v3 API via the app's existing auth path. Auto-refreshes expired access tokens using `HubSpotAuthStrategy`.

Together with `sfdc`, this skill lets Claude independently exercise both CRM providers during Gate-1 smoke work without asking the user to run queries.

## Prerequisites

- Docker postgres running (`pts services up`).
- A real `integrations` row with `provider='hubspot-crm'` seeded via OAuth (`/crm/oauth/hubspot/start` → approve in HubSpot).
- Env vars the app needs to boot: `DATABASE_URL`, `TOKEN_ENCRYPTION_KEY`, plus `HUBSPOT_CLIENT_ID` + `HUBSPOT_CLIENT_SECRET` + `HUBSPOT_REDIRECT_URI` for token refresh to succeed.
- `SYNC_INTEGRATION_ID` is optional; defaults to the most recent non-deleted `hubspot-crm` row.

Run via `mise exec --` so the project's pinned bun + node versions resolve.

## Subcommands

Each emits JSON to stdout. Errors go to stderr with exit code 1.

| Command | Example |
|---------|---------|
| `token-info` | `bun scripts/hubspot.ts token-info` — returns `hub_id`, `hub_domain`, scopes, `expires_in` |
| `list-deals` | `bun scripts/hubspot.ts list-deals --limit=10 --properties=dealname,amount,dealstage,closedate` |
| `list-companies` | `bun scripts/hubspot.ts list-companies --limit=10 --properties=name,domain,industry` |
| `list-contacts` | `bun scripts/hubspot.ts list-contacts --limit=10 --properties=firstname,lastname,email` |

All list commands accept `--after=<cursor>` for pagination (use the `paging.next.after` value from the previous response).

## Instructions

1. Always prefix with `mise exec --`: `mise exec -- bun scripts/hubspot.ts ...`
2. By default `list-*` commands return HubSpot's built-in properties. Pass `--properties=a,b,c` to include additional ones (required for custom properties).
3. When a token is stale, `HubSpotAuthStrategy` transparently refreshes it — you'll see an extra ~400ms latency on the first call, then cache for the rest of the run. No user-visible flow change.
4. **Don't** create or delete records unless the user explicitly asks. HubSpot dev sandboxes are shared across the portal; writes pollute the shared space.
5. For Gate-1 smoke-testing, prefer `scripts/hubspot-smoke.ts` — it's purpose-built for the "does auth work end-to-end" signal.

## Gate-1 smoke script

`bun scripts/hubspot-smoke.ts` runs the full extraction-validation pass:
1. Discover the hubspot-crm integration
2. `resolve()` once (cache path)
3. Mark expiry stale, `resolve()` again (forces refresh path)
4. Verify tokens rotated (HubSpot always rotates)
5. Call real HubSpot API: `tokenInfo()` + `listDeals(5)`
6. Print structured report

A passing run proves `OAuth2RefreshStrategy` works unchanged against HubSpot — the exact signal codegen-patterns issue #59 is gated on.

## Output

Raw JSON from HubSpot. Example:

```json
{
  "results": [
    {
      "id": "14542763192",
      "properties": {
        "dealname": "Meridian — Phase 2 Expansion",
        "dealstage": "qualifiedtobuy",
        "amount": "250000",
        "closedate": "2026-06-30"
      },
      "createdAt": "2026-04-15T18:22:01.533Z",
      "updatedAt": "2026-04-19T11:04:48.189Z"
    }
  ],
  "paging": { "next": { "after": "10" } }
}
```

## Current portal state (seeded 2026-04-20)

The `sales-patterns` HubSpot dev sandbox (portal `343182496`, domain `example.com`) is populated via `bun scripts/hubspot-seed.ts`:

- **1 pipeline** — `Sales Pipeline` (HubSpot's default; free-tier dev sandboxes cap at 1 deal pipeline)
- **18 companies** — 13 Meridian SaaS ports (Linear, PostHog, Vercel, Retool, Supabase, Clerk, Sentry, LaunchDarkly, Railway, Render, PlanetScale, Axiom, Statsig) + 5 partnership orgs (Cloudflare, Stripe, Zapier, Segment, AWS Activate)
- **44 contacts** — 2-3 per company
- **22 deals** partitioned via `deal_category` custom property:
  - `sales` (8): Meridian active-sales opportunities across all 7 default stages
  - `renewals` (4): subset of Meridian customers in renewal cycle
  - `prospecting` (5): pre-qualification BDR-owned deals
  - `partnerships` (5): integration/co-sell with no amount
- **Custom properties** — all created, ready for schema-sync testing:
  - `deals.meridian_custom_arr` (number)
  - `deals.deal_category` (enumeration: sales/prospecting/renewals/partnerships)
  - `companies.meridian_tier` (enumeration: platinum/gold/silver/bronze)
  - `contacts.engagement_source` (text)
- **Associations** — ~54 deal↔company + deal↔contact links

Seed is idempotent — rerunning matches existing rows by domain/email/name and skips.

To partition by category:
```bash
mise exec -- bun scripts/hubspot.ts list-deals --limit=30 --properties=dealname,dealstage,deal_category | \
  jq '.results | group_by(.properties.deal_category) | map({category: .[0].properties.deal_category, count: length})'
```

## Examples

### Confirm portal identity

```bash
mise exec -- bun scripts/hubspot.ts token-info | jq '{ hub_id, hub_domain, scopes }'
```

### Preview what's seeded

```bash
mise exec -- bun scripts/hubspot.ts list-deals --limit=5 --properties=dealname,amount,dealstage
mise exec -- bun scripts/hubspot.ts list-companies --limit=5 --properties=name,domain,industry
mise exec -- bun scripts/hubspot.ts list-contacts --limit=5 --properties=firstname,lastname,email
```

### End-to-end Gate-1 proof

```bash
mise exec -- bun scripts/hubspot-smoke.ts
```
