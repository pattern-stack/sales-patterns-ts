# Post CRM Sync Engine — Follow-ups

Items deferred by the CRM Sync Engine Overhaul epic (2026-04-18).

## Stack D — Integrations entity + real auth strategy (task #22)

Replaces every `Stub*` in `src/modules/crm/`:

- `integrations` codegen entity (credential storage, OAuth tokens encrypted)
- `sync_subscriptions` entity for cursor persistence (one per integration × entityType)
- `SalesforceAuthStrategy` — DB-backed, handles token refresh + rotation
- Redis-backed `LoopbackFingerprintStore`
- Per-integration provider dispatch (replace `STUB_PROVIDER`)
- Onboarding flow for `CrmObjectMapping` (custom SFDC object names per ADR-4)

Downstream stubs to replace:
- `src/modules/crm/auth/stub-auth.strategy.ts`
- `src/modules/crm/subscriptions/sync-subscription.store.ts` (StubSyncSubscriptionStore)
- `src/modules/crm/loopback/loopback-fingerprint.store.ts` (StubLoopbackFingerprintStore)
- `src/modules/crm/wiring/constants.ts` (STUB_PROVIDER)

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

## Upstream codegen template improvements (tracked in this repo)

- **#16** — YAML filter query generation (support `queries:` block with
  composite where-clause helpers)
- **#18** — Wire ZodValidationPipe into generated controllers (currently
  `@Body()` bypasses Zod DTOs at runtime)
- **#19** — 404 on GET after soft-delete (currently 200 null)
- **#20** — Codegen controller should pipe `@Body()` through Zod
- **#21** — Soft-deleted GET:id should 404, not 200 null

Patched locally in B6 commit for pipeline/stage/record_type/delete
use-cases + stage probability coercion; upstream fixes track in `@pattern-stack/codegen`.

## Event bus integration (B7 deferred)

`SyncCrmEntitiesUseCase` could emit events on completion for downstream
consumers (UI, analytics, LLM context refresh). Shape depends on consumer
needs — event-surface design happens when the first consumer surfaces.

Candidate events:
- `crm.sync.started` { integrationId, entityTypes, cursor }
- `crm.sync.entity.persisted` { userId, entityType, internalId, externalId }
- `crm.sync.completed` { integrationId, counts, cursor, duration }
- `crm.sync.failed` { integrationId, entityType, error }
