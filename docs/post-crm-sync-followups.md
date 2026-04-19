# Post CRM Sync Engine — Follow-ups

Items deferred by the CRM Sync Engine Overhaul epic (2026-04-18).

## Stack D remaining (partial — auth + OAuth + encryption landed 2026-04-19)

**Done in Stack D:**
- `integrations` codegen entity with encrypted token storage (D1)
- AES-256-GCM `EnvEncryptionKey` + swappable `IEncryptionKey` port (D2)
- Integration lifecycle use cases (D3): connect / disconnect / refresh / list
- `SalesforceAuthStrategy` with auto-refresh + `IntegrationBrokenError` (D4)
- OAuth initiate + callback controller with single-use CSRF state (D5)
- `CrmModule` env-gated auth strategy: real in prod, stub in dev/test (D6)

**Still stubbed after Stack D (Stack D prod follow-ups):**
- `StubSyncSubscriptionStore` — cursor persistence. Needs a
  `sync_subscriptions` codegen entity or JSON column on `integrations`.
- `StubLoopbackFingerprintStore` — swap for Redis for cross-process safety.
- `InMemoryOAuthStateStore` — swap for Redis in prod; CSRF state leakage
  if the process restarts mid-flow.
- `STUB_PROVIDER` hardcode in `wiring/constants.ts` — replace with
  per-integration dispatch keyed on `integrations.provider`.
- `SALESFORCE_CLIENT_ID` query-string `userId` on `/start` — replace
  with session-auth'd `req.user` once auth middleware lands.
- Onboarding flow for `CrmObjectMapping` (custom SFDC object names per ADR-4).

## HubSpot adapter — Stack 3 of original spec

Parallel to Salesforce: `HubSpotCrmAdapter implements ICrmPort`, reuses all
v2 use cases + sync ports unchanged.

- `HubSpotRestClient` wrapping `@hubspot/api-client`
- OAuth + scope management (fast follow from Stack D)
- Associations API → CanonicalAssociation mapping (HubSpot labels vs SFDC
  OpportunityContactRole)
- Auto-detected CrmObjectMapping (Deal → opportunity, Company → account,
  Contact → contact)

## opportunity_stage_history temporal junction (ADR-11)

Track when each opportunity entered/exited each stage. Enables Jolt Effect
analytics (stage regression, time-in-stage, engagement drop detection).

- Codegen entity: `opportunity_stage_history` with `entered_at`, `exited_at`,
  FK to opportunity + stage
- Hook into `SyncCrmEntitiesUseCase` post-persist: when canonical_state
  changes vs previous row, close current row and open new
- Analytics queries: "stuck in developing > N days", "regressed from
  negotiating → developing"

## UI surfacing of sync runs

- Sync status bar (queued / running / complete / failed)
- Last sync timestamp per entity type
- Error detail + retry button
- Needs event emission on sync completion (deferred from B7)

## Real Salesforce sandbox integration test

Currently B8's E2E runs against a mocked jsforce Connection. A true
sandbox test:

- Authenticated sandbox SFDC org with canonical test fixtures
- Run sync → fetch subset → assert against fixture expectations
- Gated by env vars (org URL + test user credentials)
- Nightly CI only (slow + rate-limited)

## Upstream codegen template improvements — LANDED (2026-04-19)

All five items merged upstream via stacked PRs #53 → #54 → #55 on
`pattern-stack/codegen-patterns`:

- ✅ YAML filter query generation (PR #54, task #16)
- ✅ ZodValidationPipe wired into generated controllers (PR #54, task #18)
- ✅ 404 on GET after soft-delete (PR #54, task #19) — duplicates of 20/21 cleaned up
- ✅ `eav: true` paired-read + compound-write templates (PR #53) — the primary EAV work
- ✅ `eav_value_table: true` flag lifts compound methods into generated services (PR #55) — slims consumer contract

**Follow-up in this repo:** once a release tag cuts containing #53–#55,
bump `@pattern-stack/codegen` + rerun `pts codegen init && pts codegen gen-all`.
Regenerated output will supersede A0/A0.5/A0.6 hand work in
`src/shared/base-classes/*` and `src/modules/field_values/` — pure cleanup,
current hand-extended files still function identically.

## Event bus integration (B7 deferred)

`SyncCrmEntitiesUseCase` could emit events on completion for downstream
consumers (UI, analytics, LLM context refresh). Shape depends on consumer
needs — event-surface design happens when the first consumer surfaces.

Candidate events:
- `crm.sync.started` { integrationId, entityTypes, cursor }
- `crm.sync.entity.persisted` { userId, entityType, internalId, externalId }
- `crm.sync.completed` { integrationId, counts, cursor, duration }
- `crm.sync.failed` { integrationId, entityType, error }
