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

## HubSpot adapter — Stack 3 (MOVED — now active epic)

**Status (2026-04-20):** No longer deferred. Split across auth + seed +
adapter phases:

- **Auth** (DONE): `HubSpotAuthStrategy` ships, validates
  `OAuth2RefreshStrategy` base class extraction. See
  `docs/gate-1-auth-extraction-findings.md`.
- **Seed** (DONE): `scripts/hubspot-seed.ts` populates the connected
  sandbox with 22 deals / 18 companies / 44 contacts / 4 custom properties.
- **Adapter** (ACTIVE): Tracked as epic
  [`pattern-stack/sales-patterns-ts#1`](https://github.com/pattern-stack/sales-patterns-ts/issues/1)
  with 9 children (HS-1 → HS-9). Orchestrate handoff doc:
  `docs/handoff-stack-3-hubspot-adapter.md`.

Remaining scope on the adapter side:
- `HubSpotCrmAdapter implements ICrmPort` (HS-4)
- `hubspot-mapper.ts` (HS-3)
- Canonical model extensions: `pipelineExternalId` on `CanonicalOpportunity` (HS-2)
- Schema-sync describe methods (HS-5)
- Phase 1 sync wiring: `HubSpotPollStrategy` + sinks (HS-6)
- Per-integration provider dispatch + retire `STUB_PROVIDER` hardcode (HS-7)
- End-to-end smoke against seeded portal (HS-8)
- Extraction findings doc (HS-9) — gates any upstream movement

## Association identity model — pair-identity vs row-identity providers

`CanonicalAssociation.externalId: string` assumes providers issue a row ID
for the relationship itself (SFDC `OpportunityContactRole.Id`). HubSpot
doesn't — deal↔contact links have no row ID, the pair `(dealId, contactId)`
IS the identity. Current handling synthesizes `externalId =
"${dealId}:${contactId}"`, which works for inbound upsert but breaks:

- **Delete/recreate detection** — remove Jane, re-add Jane next week;
  synthesized externalId is identical, upsert is a no-op. Lost Jolt Effect
  signal.
- **Role-change writes** — SFDC allows `PATCH OpportunityContactRole/{id}`;
  HubSpot requires delete-then-create, racing inbound sync.
- **Port leak** — `ICrmPort.updateAssociation` (if added) would encode the
  asymmetry via string concatenation rather than naming it.

**Proper fix = ADR-11 temporal junctions** (see next section). Identity
becomes `(source, target, valid_from)`; provider row IDs become preserved
reference fields, not primary keys. Both provider shapes converge.

**Interim port cleanup** (lower-cost, doesn't solve lifecycle): replace
`externalId: string` with a discriminated union:
`identity: { type: 'rowId'; externalId: string } | { type: 'pair'; sourceExternalId; targetExternalId }`.
Makes the asymmetry explicit instead of hiding it in a synthesized string.

**Scope implication for outbound writes (Stack 4):** HubSpot outbound must
stay entity-fields-only until this is resolved. SFDC association writes
work fine (row ID available) but keep parity for now.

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

## NestJS DI × Biome `import type` foot-gun (HS-6 incident)

When `bunx @biomejs/biome check --write` runs on a file that injects a class via NestJS constructor DI, Biome's `organizeImports` safe-fix can silently demote `import { X }` to `import type { X }` because X appears only as a constructor parameter type annotation. TypeScript erases type-only imports at compile time, so NestJS can no longer use the class as a DI token at runtime — producing `Nest can't resolve dependencies of Foo (?, ...)` boot errors. The fix is to restore value imports for any class that NestJS must resolve at runtime. To avoid the issue: after any `biome --write` on files containing `@Injectable()` or `@Inject()`, grep the diff for newly-added `import type` lines and restore them to `import { ... }` for any class used as a constructor parameter.

## Per-integration write dispatch (Stack 4 follow-up)

`CrmModule` hardcodes `WriteCrmFieldUseCase` with `SalesforceCrmAdapter`
at `crm.module.ts:388`. HubSpot writes via DI pick the wrong adapter.
Needs the same per-integration dispatch HS-7 introduced for poll
strategies — key on `integrations.provider` and select the adapter.

Smoke scripts (`scripts/{hubspot,sfdc}-write-smoke.ts`) work around this
by constructing `WriteCrmFieldUseCase` directly. Production REST/MCP
surface (when added) cannot.

## Event bus integration (B7 deferred)

`SyncCrmEntitiesUseCase` could emit events on completion for downstream
consumers (UI, analytics, LLM context refresh). Shape depends on consumer
needs — event-surface design happens when the first consumer surfaces.

Candidate events:
- `crm.sync.started` { integrationId, entityTypes, cursor }
- `crm.sync.entity.persisted` { userId, entityType, internalId, externalId }
- `crm.sync.completed` { integrationId, counts, cursor, duration }
- `crm.sync.failed` { integrationId, entityType, error }
