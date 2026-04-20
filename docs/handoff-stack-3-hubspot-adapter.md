# Orchestrate Handoff — CRM Stack 3 (HubSpot CRM Adapter)

**Date created:** 2026-04-20
**Target:** a fresh `/orchestrate` session that picks up this epic from cold.
**Epic:** [`pattern-stack/sales-patterns-ts#1`](https://github.com/pattern-stack/sales-patterns-ts/issues/1)
**Repo:** `pattern-stack/sales-patterns-ts` (was dealbrain-v2; same code, new remote)

---

## Read this document first, then the context load list. Then start.

You are picking up **CRM Stack 3**: implementing `HubSpotCrmAdapter` as the second concrete `ICrmPort` consumer. `SalesforceCrmAdapter` already ships and works end-to-end. HubSpot is the second provider that validates the port's shape.

This handoff is self-contained. Everything you need to execute is either in this doc, in the referenced files, or in the GitHub issues (#1 parent, #2–#10 children).

---

## Primary references (load in order)

1. **This doc** — overall orientation, DO-NOT-START-WITHOUT-READING items
2. **Root `CLAUDE.md`** — architecture, subsystems, layer rules, auth subsystem layout
3. **Parent epic [#1](https://github.com/pattern-stack/sales-patterns-ts/issues/1)** — children, acceptance criteria, architectural guardrails
4. **Per-child issues [#2–#10](https://github.com/pattern-stack/sales-patterns-ts/issues)** — individual scope, files, acceptance
5. **[`docs/gate-1-auth-extraction-findings.md`](./gate-1-auth-extraction-findings.md)** — the pattern precedent. This work mirrors Gate-1 auth shape-wise.
6. **[`specs/2026-04-16-crm-sync-engine-overhaul.md`](../specs/2026-04-16-crm-sync-engine-overhaul.md)** — original architecture. HubSpot was always planned as Stack 3.
7. **[`src/modules/crm/adapters/salesforce-crm.adapter.ts`](../src/modules/crm/adapters/salesforce-crm.adapter.ts)** + **[`salesforce-mapper.ts`](../src/modules/crm/adapters/salesforce-mapper.ts)** — the reference implementation. Mirror the shape, not the SFDC-isms.
8. **[`.claude/skills/hubspot/SKILL.md`](../.claude/skills/hubspot/SKILL.md)** — HubSpot CLI usage + seeded sandbox state

---

## State snapshot — what's done, what's blocked

### Done (on `main`)
- ✅ Phase 1 sync engine (`ExecuteSyncUseCase<T>` + protocols + strategies + sinks)
- ✅ Salesforce CRM adapter + smoke fixes + SFDC CLI
- ✅ Gate-1 auth extraction: `OAuth2RefreshStrategy` base class with 4 hooks, `HubSpotAuthStrategy` as second consumer, `src/subsystems/auth/` hoist
- ✅ HubSpot OAuth end-to-end: install flow works, integration row persists with 13 scopes including `crm.schemas.*.write`
- ✅ HubSpot Meridian seed: 22 deals / 18 companies / 44 contacts / 4 custom props / ~54 associations in portal `343182496` (`findtempo.co`)
- ✅ HubSpot REST client has **read + write** methods (list, get, search, create, update, associate, listPipelines, listProperties, createPipeline, createProperty). Adapter will reuse these.

### Not done (this epic's scope)
- `HubSpotCrmAdapter implements ICrmPort` — the whole adapter class
- Canonical model extension: `pipelineExternalId` on `CanonicalOpportunity`
- `hubspot-mapper.ts` — record → canonical projection
- HubSpot describe methods (schema sync)
- `HubSpotPollStrategy` + sinks for the Phase 1 sync engine
- Per-integration provider dispatch (retire `STUB_PROVIDER` hardcode)
- End-to-end smoke validation
- Extraction findings doc (HS-9)

### Not scope (deferred)
- Outbound writes via the adapter (`create`/`update`/`updateMany` methods). Stub them with `throw new Error('not yet implemented')` and ticket a follow-up.
- `CrmAdapterBase` class extraction — **explicitly forbidden** in this epic. See architectural guardrails below.
- Paid-tier multi-pipeline features (sandbox caps at 1 pipeline; deal_category property partitions the 22 seeded deals instead).
- Meridian seed for SFDC — v1 DB pull is a separate concern; OAuth install is already wired.
- Custom object mapping (HubSpot standard objects are all we need).

---

## Architectural guardrails — DO NOT VIOLATE

These are load-bearing. Violating them is why we established the Gate-1 extraction pattern.

### 1. Build HubSpot standalone first. No base class.

`HubSpotCrmAdapter` ships as a free-form `class HubSpotCrmAdapter implements ICrmPort`. Its private methods (mapping, cursor handling, association parsing) live inside the adapter. You do NOT extract a `CrmAdapterBase` during this epic.

**Why:** the Gate-1 auth extraction worked because we had SFDC shipped, then built HubSpot free-form, then compared side-by-side. The four hooks on `OAuth2RefreshStrategy` came from empirical comparison, not guessing. Doing the same here means HS-9 findings will be honest about what genuinely overlaps (likely much less than you'd guess — SOQL and REST are structurally different).

HS-9 is the explicit gate for any future extraction work. Nothing upstream moves until HS-9 produces a findings doc.

### 2. `ICrmPort` is the public contract. Don't add optional hooks.

Don't add `parseStage?: ...`, `canonicalize?: ...`, etc. to `ICrmPort`. Those are adapter internals. Consumers (`SyncCrmEntitiesUseCase`, `SyncCrmSchemaUseCase`, `WriteCrmFieldUseCase`) never call them. Optional methods on an interface that are actually required per-adapter defeat both concepts.

### 3. Shared helpers that are genuinely provider-neutral move to shared modules, NOT onto a base class

Example: `suggestCanonicalState` is a pure regex heuristic on stage names. It has nothing SFDC-specific about it. During this epic you should relocate it:

- From: `src/modules/crm/adapters/salesforce-mapper.ts` (where it currently lives, exported)
- To: `src/modules/crm/stages/canonical-state.ts` (new file; provider-neutral home)

Both adapters import from the new location. This is a small refactor that clears one piece of SFDC-ism leakage.

### 4. Layer rules (from CLAUDE.md) — no exceptions

- **Repositories:** single-table, no business logic.
- **Services:** own-domain writes only. May read cross-domain repos. No event emission, no external calls.
- **Use cases:** cross-domain writes, event emission, external calls, orchestration.
- **Sinks:** Phase 1 sync pattern. Act as cross-domain write coordinators (same transaction handle passed across service calls), per ADR-13 revised.

The HubSpot sinks (HS-6) reuse the existing `OpportunitySyncSink` / `AccountSyncSink` / `ContactSyncSink` if they're provider-agnostic at that layer. If they embed SFDC-isms, lift those to the adapter/mapper layer instead of forking the sinks.

### 5. Preserve ALL green tests

`bun test` must stay at 133+ passing / 0 failing throughout. The SFDC tests are the regression signal. If a SFDC test breaks during this work, you've leaked HubSpot concerns into shared code — back it out immediately.

---

## Execution order (topologically sorted)

**Strict dependencies:** HS-1 → HS-2 → HS-3 → HS-4 → (HS-5 ∥ HS-6) → HS-7 → HS-8 → HS-9

| # | Issue | Scope | Blocker for next |
|---|---|---|---|
| HS-1 | [#2](https://github.com/pattern-stack/sales-patterns-ts/issues/2) | HubSpotRestClient sync-read methods | HS-3, HS-4, HS-5 |
| HS-2 | [#3](https://github.com/pattern-stack/sales-patterns-ts/issues/3) | Canonical model: `pipelineExternalId` | HS-3 |
| HS-3 | [#4](https://github.com/pattern-stack/sales-patterns-ts/issues/4) | `hubspot-mapper.ts` | HS-4 |
| HS-4 | [#5](https://github.com/pattern-stack/sales-patterns-ts/issues/5) | `HubSpotCrmAdapter` class | HS-5, HS-6 |
| HS-5 | [#6](https://github.com/pattern-stack/sales-patterns-ts/issues/6) | Describe methods | HS-7 |
| HS-6 | [#7](https://github.com/pattern-stack/sales-patterns-ts/issues/7) | Sync strategies + sinks | HS-7 |
| HS-7 | [#8](https://github.com/pattern-stack/sales-patterns-ts/issues/8) | Module dispatch + retire `STUB_PROVIDER` | HS-8 |
| HS-8 | [#9](https://github.com/pattern-stack/sales-patterns-ts/issues/9) | E2E smoke | HS-9 |
| HS-9 | [#10](https://github.com/pattern-stack/sales-patterns-ts/issues/10) | Extraction findings doc | (nothing — epic closes after this) |

Each child issue has its own acceptance criteria inline. Read the issue, implement, open a commit (preferably PR) per child.

**Parallelizable:** HS-5 and HS-6 can run concurrently after HS-4 lands — they touch different files (describe methods vs sync strategies) and neither depends on the other.

---

## Quality gates (run after EVERY child)

```bash
mise exec -- bun run typecheck       # must be clean
mise exec -- bun test                 # must stay at 133+ passing
mise exec -- bunx @biomejs/biome check $(git diff --name-only)  # check changed files only
```

If any gate fails, fix before moving on. Don't commit red.

For the smoke step (HS-8 specifically):

```bash
# Boot backend (keep running)
mise exec -- bun src/main.ts

# Verify HubSpot integration row present
curl -s http://localhost:9000/integrations | jq '.[] | select(.provider=="hubspot-crm") | {id, externalAccountId}'

# Run sync
mise exec -- bun scripts/hubspot-sync-now.ts   # or use the updated sync-now.ts with SYNC_INTEGRATION_ID

# Verify rows landed
curl -s http://localhost:9000/opportunities | jq 'length'  # expect 22
curl -s http://localhost:9000/accounts | jq 'length'       # expect 18
curl -s http://localhost:9000/contacts | jq 'length'       # expect 44
```

---

## Environment prerequisites

Before starting, verify:

```bash
# Docker services up
docker ps | grep postgres   # expect dealbrain-v2-postgres

# Backend env vars loaded
grep -E "^(HUBSPOT|SALESFORCE|TOKEN_ENCRYPTION)" .env | sed 's/=.*/=<set>/'

# HubSpot integration already installed
docker exec dealbrain-v2-postgres psql -U dealbrain-v2 -d dealbrain-v2 \
  -c "SELECT provider, external_account_id FROM integrations WHERE deleted_at IS NULL;"
# expect: hubspot-crm | 343182496  (and optionally salesforce-crm too)

# HubSpot sandbox seeded
mise exec -- bun scripts/hubspot.ts list-deals --limit=1 | jq '.results[0].properties.dealname'
# expect a real deal name (e.g. "Linear — Expansion Enterprise")
```

If any of these fails, fix before starting. **Do not** re-run the seed blindly — it's idempotent but a fresh HubSpot install flow is required if the integration row is missing (`DELETE FROM integrations WHERE provider='hubspot-crm';` then navigate to `http://localhost:9000/crm/oauth/hubspot/start?userId=11111111-1111-1111-1111-111111111111` in Arc).

---

## Known pitfalls + how to avoid them

### 1. HubSpot Search API rate limit
4 req/s. If you paginate via `/search` endpoints (which you should — they support `hs_lastmodifieddate` filters), build in a throttle. The seed script uses 300ms delays; for adapter sync you may want exponential backoff on 429.

### 2. Pipeline ID on HubSpot deals
HubSpot deals carry `properties.pipeline` which is the pipeline's external id. Your `hubspot-mapper` MUST stamp `pipelineExternalId` on every `CanonicalOpportunity`. The SFDC mapper stamps `'default'`; HubSpot's is real.

### 3. Stage uniqueness is per-pipeline
Same stage NAME can exist in different HubSpot pipelines with different semantics. Your sink-side resolution of `(pipeline_external_id, stage_external_id) → stages.id` is load-bearing. Don't match by stage name alone.

### 4. HubSpot associations are labeled, not role-in-a-junction-row
SFDC `OpportunityContactRole` has a `Role` field on the junction object itself. HubSpot `associationTypeId` points at a custom label definition. For the first pass, use the default `deal_to_contact` type id (3) — custom labels (champion / decision_maker) need label discovery via `/crm/v4/associations/deal/contact/labels`. That's a follow-up; stick to default for HS-4.

### 5. Session expiration
HubSpot returns 401 on expired access tokens (no separate INVALID_SESSION_ID concept like SFDC). Your adapter should throw a `HubSpotSessionExpiredError` that `withAuthRetry` can catch. The test pattern exists in `src/modules/crm/clients/__tests__/salesforce-rest.client.test.ts` — mirror it.

### 6. Don't touch the shims
`src/modules/crm/auth/with-auth-retry.ts` etc. are 1-line re-export shims from the Gate-1 hoist. Don't "clean them up" during this epic. Shim cleanup is a separate follow-up so we don't mix concerns.

### 7. HubSpot custom property `meridian_custom_arr`
The seed added this as a `number` property. When the sink EAV-writes custom fields, `meridian_custom_arr` should land in `field_values` — but ONLY if `SyncCrmSchemaUseCase` ran first to populate `field_definitions`. HS-8 validates this end-to-end; the D9 schema-sync-first pattern is already in place.

### 8. `patterns.yaml` + `src/generated/*` untracked files
When `pts dev` runs, it drops frontend React hooks into `src/generated/{api,hooks,…}`. Those are already excluded from `tsconfig.json`. Don't re-include them. Don't commit them. They're pts tooling artifacts.

---

## What each child's "done" looks like

| # | Done looks like |
|---|---|
| HS-1 | New sync-read methods on client, unit tests with mocked fetch, typecheck clean. No changes to existing list/tokenInfo/create/associate methods. |
| HS-2 | `CanonicalOpportunity.pipelineExternalId: string` field added. SFDC mapper stamps `'default'`. All 133 tests green. |
| HS-3 | `hubspot-mapper.ts` + fixtures. Each mapper has unit tests. Typecheck clean. |
| HS-4 | `HubSpotCrmAdapter` class with `sync`/`get`/`backfill`/`syncAssociations` working against real HubSpot API. Unit tests mirror `salesforce-crm.adapter.test.ts`. Write methods stubbed. |
| HS-5 | All 5 describe methods implemented. `SyncCrmSchemaUseCase` runs against HubSpot integration and persists correct `pipelines` + `stages` + `field_definitions` + `record_types` (empty for HubSpot) + picklists. |
| HS-6 | 3 HubSpot poll strategies registered in `CrmSyncModule`. Sinks unchanged if possible. Backend boots cleanly with both SFDC + HubSpot registered. |
| HS-7 | `STUB_PROVIDER` reference removed. `CRM_PORT_REGISTRY` dispatches by `integration.provider`. SFDC sync still works (regression check). `CLAUDE.md` stubs table updated. |
| HS-8 | `scripts/hubspot-sync-now.ts` runs → 22 opportunities + 18 accounts + 44 contacts + ~54 junctions in local DB. `canonical_state` populated. Incremental sync after edit works. |
| HS-9 | `docs/stack-3-hubspot-adapter-findings.md` written. Honest assessment of overlap (zero, small, or substantial). Upstream issue `codegen-patterns#113` updated with findings link. |

---

## When you hit something unclear

Default to SFDC for precedent. `SalesforceCrmAdapter` + `salesforce-mapper.ts` + `salesforce-rest.client.ts` cover every surface HubSpot needs. The shape is proven; replicate it.

If SFDC does something that feels wrong for HubSpot, don't cargo-cult. Write HubSpot the way HubSpot's API wants. That's the whole point of this epic — finding where the two diverge tells us what's genuinely shared vs SFDC-specific.

---

## Definition of "epic complete"

- All 9 children closed
- HS-8 smoke passes: HubSpot sync pulls real data into local DB end-to-end
- HS-9 findings doc written and committed
- `codegen-patterns#113` updated with findings link (or closed if no extraction warranted)
- CLAUDE.md stubs section reflects `STUB_PROVIDER` removal
- `docs/post-crm-sync-followups.md` updated to reflect HubSpot adapter as complete
- All tests green, typecheck clean
- `docs/handoff-stack-3-hubspot-adapter.md` (this file) gets its own "Epic complete" section appended with the actual outcome + commit hashes

---

## For the orchestrator agent: operational style

- **Work one child at a time.** Don't parallelize until HS-4 is in (it's the key blocker).
- **Commit after every child** with a descriptive message following the existing style (`feat(crm): HS-X — <subject>`). Push to main.
- **Update the parent epic checkbox** after each child closes.
- **Don't scope-creep.** Each child is sized to be completable. Resist "while I'm here, let me also fix X." Open a follow-up issue instead.
- **Red tests halt everything.** If typecheck or tests break, fix before moving forward. Never commit red.
- **Ask when something's materially outside scope** — e.g., if HubSpot returns a response shape we didn't anticipate and it requires a big refactor, pause and surface the question.
- **HS-9 is where you're honest about the findings.** Don't pre-decide whether extraction is warranted. Let the code comparison tell you.

Good luck. The pattern is proven, the sandbox is seeded, the auth layer works. This is mechanical execution of a well-specced plan.
