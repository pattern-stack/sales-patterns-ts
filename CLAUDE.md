# CLAUDE.md

Dealbrain v2 — greenfield rebuild using codegen-patterns (Clean-Lite-PS architecture).

## Guiding Specs

The **CRM Sync Engine Overhaul** (`specs/2026-04-16-crm-sync-engine-overhaul.md`) is the primary architecture document. It defines:
- Three canonical CRM entities: `opportunity`, `account`, `contact` (ADR-1)
- Six canonical stage states: qualifying → developing → proposing → negotiating → closed_won → closed_lost (ADR-2)
- ICrmPort hexagonal interface with provider-agnostic adapters (Salesforce first, HubSpot fast-follow)
- Mandatory service layer at the API boundary (ADR-9)
- Domain-owned entity graph, not provider-supplied (ADR-3)
- EAV dual-write orchestrated in use cases that compose the entity service + `FieldValueService` (ADR-13 revised — see `specs/2026-04-18-adr-13-14-eav-and-patterns.md`)

The **EAV → Dimension Sets** spec (`specs/2026-04-16-eav-dimension-sets.md`) plans the evolution from flat EAV to structured field groups. Build order: CRM sync engine first (with flat EAV), then evolve storage to dimension sets independently.

The **codegen-evolution-data-model** docs (`docs/codegen-evolution-data-model/`) describe the long-term canonical model vision (Person/Organization/Opportunity/Engagement pillars). These inform future direction but are not what we're building first.

## Architecture

DDD + Hexagonal. Four strict layers with enforced unidirectional dependencies:

```
Controller → Use Case → Service → Repository → Database
                                        ↓
External Systems ← Adapters ← Ports ← Use Cases
```

**Layer rules** (aligned with codegen-patterns ADR-003 + ADR-004):
- **Repository** — data access for a single table. Extends a family base class. No business logic.
- **Service** — DDD aggregate for a domain. Composes one or more repositories. Domain logic and convenience methods.
  - **May** read any repository (cross-domain reads allowed — ADR-004).
  - **May** call other services **in the same domain**.
  - **May NOT** write to repositories outside its own domain.
  - **May NOT** emit events, enqueue jobs, call external systems (those are use-case concerns — ADR-003).
  - **Mandatory API boundary** (ADR-9) — controllers/use cases call services, never repositories directly.
- **Use Case** — business workflow with side effects. Composes multiple services (including across domains). Owns the transaction for cross-domain writes. Emits events, enqueues jobs, calls external ports, invokes LLM/agents.
- **Controller** — thin REST adapter (NestJS `@Controller`). Calls use cases only. tRPC and MCP are planned extensions.

**Cross-domain write pattern (EAV, junctions, workflows):** Use case composes service A + service B, opens a `db.transaction`, passes the same `tx` handle to each service call. Each service still only writes its own domain; atomicity comes from the shared transaction. This is why `CrmEntityService<T>` was dropped — EAV dual-write belongs in a use case composing `OpportunityService + FieldValueService`, not in a service-layer mixin that would reach across domains.

**Entity families** (from `@pattern-stack/codegen` — each has a repository + service base class):
- **synced** — CRM-synced entities with `findByExternalId`, `syncUpsert`, `findAllByUserId`. Used by: opportunity, account, contact.
- **activity** — time-ordered events with `findByDateRange`, `findByOpportunityId`, `findRecentByOpportunityId`. Used by: meeting, email, transcript.
- **knowledge** — AI pipeline entities with `semanticSearch`, `updateStatus`, `findPendingByOpportunityId`. Used by: artifact, fact, content chunks.
- **metadata** — configuration/EAV entities with `upsertMany`, `findByEntityIdAndType`, `listHistory`. Used by: field_definition, field_value.
- **base** — default family with standard CRUD only. Used by: user, integration, sync_job.

**Behaviors** (cross-cutting concerns added via YAML):
- `timestamps` — auto `created_at`/`updated_at`
- `soft_delete` — `deleted_at` column, filtered from queries
- `user_tracking` — `created_by`/`updated_by` FK to users
- `external_id_tracking` — `external_id`, `provider`, `provider_metadata` columns

**Subsystems (from codegen):** events, jobs, cache, storage, analytics. All follow Protocol → Backend → Factory.
**Planned extensions (dealbrain-specific):** broadcast, integrations, llm, agents. Will follow the same pattern.

## Codegen Workflow

Entities are defined in YAML, then generated via `@pattern-stack/codegen` (clean-lite-ps pipeline):

```bash
pts codegen entity new <name>    # Generate module from entities/<name>.yaml
pts codegen gen-all              # Generate all entity modules
```

**Per entity, codegen generates 11-12 files:**
- `<entity>.entity.ts` — Drizzle pgTable schema + TypeScript type + relations
- `<entity>.repository.ts` — extends family base + declarative query methods
- `<entity>.service.ts` — extends family base + WithAnalytics mixin
- `<entity>.controller.ts` — GET routes via use cases (write routes are hand-written)
- `<entity>.module.ts` — NestJS wiring
- `dto/create-*.dto.ts`, `dto/update-*.dto.ts`, `dto/output-*.dto.ts` — Zod schemas
- `use-cases/find-by-id.ts`, `use-cases/list.ts` — generated read use cases
- `use-cases/declarative-queries.ts` — generated from `queries:` block (if present)

**What you customize after generation:**
- Write use cases (create, update, delete, domain workflows)
- Service methods (domain logic, cross-repo reads)
- Entity-specific repository queries (beyond what `queries:` block generates)

See `.claude/primitives/codegen/clean-lite-ps.md` for the full YAML schema reference.

Generated files that have been hand-extended (preserved on regen) are tracked in `docs/hand-extended-generated-files.md`. Add an entry there when you extend a generated file, and put a `HAND-EXTENDED GENERATED FILE` banner at the top of the file.

## Project Structure

```
specs/                            # Architecture specs (CRM sync, EAV evolution)
entities/                         # YAML entity definitions for codegen
docs/                             # Domain model docs (reference + aspirational)
apps/backend/src/
  modules/
    <domain>/                     # One folder per domain aggregate (codegen output)
      <domain>.entity.ts          # Drizzle table + TS type
      <domain>.repository.ts      # Extends family base
      <domain>.service.ts         # DDD aggregate
      <domain>.controller.ts      # REST adapter
      <domain>.module.ts          # NestJS wiring
      dto/                        # Zod schemas
      use-cases/                  # Business workflows
        index.ts                  # Barrel — the API surface
    subsystems/                   # Infrastructure (Protocol → Backend → Factory)
  shared/
    base-classes/                 # Family base repos + services
```

## Commands

Managed via [`pts`](https://github.com/pattern-stack/pattern-stack) (Pattern Stack CLI). Config lives in `patterns.yaml`; codegen engine path resolves from there.

```bash
pts services up                  # Start Docker services (postgres, redis)
pts services down                # Stop services
pts dev                          # Start full development environment
pts codegen entity validate      # Lint all entity YAMLs
pts codegen gen-all              # Regenerate all modules from YAML
pts codegen entity new <name>    # Generate a single entity
pts doctor                       # Environment health check
```

Ports are offset per project (current offset: +1000 — postgres=6432, backend=9000). See `.env` for the full map. DB URL pattern: `postgresql://dealbrain-v2:password@localhost:6432/dealbrain-v2`.

## Code Style

- **Formatter/Linter:** Biome (indent: 2 spaces, quotes: double)
- **TypeScript:** Strict mode, no `any`, no biome-ignore
- **Validation:** Zod everywhere (DTOs, event bodies, tool inputs)
- **Tests:** Vitest, integration-first (real DB via TestContainers, mock only external ports)

## Related Repos

- **codegen-patterns** — `/Users/dug/Projects/sandbox/codegen-patterns` — template source of truth (`@pattern-stack/codegen`)
- **agentic-patterns-ts** — `/Users/dug/Projects/sandbox/agentic-patterns-ts` — agent framework (`@agentic-patterns/core`, `@agentic-patterns/runtime`, `@agentic-patterns/server`)
- **dealbrain v1** — `/Users/dug/Projects/dealbrain` — reference implementation (v1 patterns, not to be copied verbatim)

## Key Decisions

- No facade layer — barrel exports in `use-cases/index.ts` provide discoverability
- Every operation (read + write) goes through a use case — uniform contract
- Read use cases are generated one-liners — codegen handles the boilerplate
- **Cross-domain writes MUST go through use cases composing multiple services** (no service-to-service cross-domain writes; no service-to-repo cross-domain writes). Use case opens the transaction and passes `tx` to each service call.
- **Services: multi-repo reads OK; same-domain service-to-service OK; cross-domain writes never.**
- Hexagonal ports for ALL external systems (CRM, LLM, storage, etc.)
- Canonical CRM schemas define the sales-expert field model, providers are adapters
- Mandatory service layer (ADR-9) — presentation never calls repos directly
- Single `fields` bag from CRM adapters — **the use case** splits `{ fields, ...core }` and routes to the entity service + `FieldValueService` in one transaction (ADR-13 revised)
- **EAV reads live on the service as paired methods** (`findById` / `findByIdWithFields`, `list` / `listWithFields`). Service reads `FieldValueRepository` directly (cross-domain read is allowed at the service layer per ADR-004). Two concrete return types beat one method with a flag — better autocomplete, cleaner codegen.
- EAV handles dynamic/custom fields; dimension sets will structure high-value field groups later
- YAML drives everything: `eav: true` on an entity makes codegen emit the paired read methods + the compound-write use cases automatically (pairs with upstream codegen-patterns PR #52's `generate.writes` flag)

## CRM Sync Engine v2 — What's Stubbed

The CRM sync engine (`src/modules/crm/`) landed via the CRM Sync Engine
Overhaul epic (2026-04-18), Stack D (2026-04-19) replaced the auth path,
and **#50 (2026-04-25) converged HubSpot onto the upstream sync subsystem**
(`ExecuteSyncUseCase<T>` + `IChangeSource<T>` + `ISyncSink<T>` +
`PostgresCursorStore`). Remaining stubs:

| Stub | Location | Replaces with |
|------|----------|---------------|
| `StubLoopbackFingerprintStore` | `loopback/loopback-fingerprint.store.ts` | Redis-backed store for cross-process loopback suppression (follow-up) |
| `InMemoryOAuthStateStore` | `auth/oauth/oauth-state.store.ts` | Redis-backed state store (follow-up) |

**Resolved:** `StubSyncSubscriptionStore` removed in #50 — `PostgresCursorStore`
now persists per-entity cursors. SFDC stays on the legacy `SyncCrmEntitiesUseCase`
path until SFDC change sources land in a follow-up; HubSpot routes through
`CrmSyncOrchestrator` via `crm-sync.factory.ts` provider dispatch.

**Auth strategy is now env-gated** (Stack D / D6): CrmModule picks
`SalesforceAuthStrategy` when `SALESFORCE_CLIENT_ID` + `SALESFORCE_CLIENT_SECRET`
are present, else falls back to `StubAuthStrategy` for dev/test. The real
strategy is backed by the `integrations` codegen entity and refreshes
OAuth tokens automatically on expiry. AES-256-GCM at rest via
`EnvEncryptionKey` (`TOKEN_ENCRYPTION_KEY` env var).

Stack D env vars:
- `TOKEN_ENCRYPTION_KEY` — 32-byte base64 (required for encryption; generate with `openssl rand -base64 32`)
- `SALESFORCE_CLIENT_ID`, `SALESFORCE_CLIENT_SECRET` — connected-app credentials
- `SALESFORCE_AUTH_DOMAIN` — `login.salesforce.com` (prod, default) or `test.salesforce.com` (sandbox)
- `SALESFORCE_REDIRECT_URI` — matches registered connected-app redirect
- `CRM_OAUTH_SUCCESS_REDIRECT` — UI landing URL after successful connect

See `docs/b8-smoke-recipe.md` for manual verification (OAuth flow + sync)
and `docs/post-crm-sync-followups.md` for the full deferred-work list.

## Auth Subsystem (Gate-1 extraction, 2026-04-20)

`OAuth2RefreshStrategy` was extracted from `SalesforceAuthStrategy` and
validated by shipping `HubSpotAuthStrategy` as a second consumer. The
generic auth primitives now live under `src/subsystems/auth/`:

- `protocols/` — `IAuthStrategy`, `IEncryptionKey`, `IOAuthStateStore`
- `runtime/` — `OAuth2RefreshStrategy` (abstract, template-method),
  `withAuthRetry`, `IntegrationBrokenError`
- `backends/` — `EnvEncryptionKey` (AES-256-GCM), `InMemoryOAuthStateStore`

Old import paths (`src/modules/crm/auth/with-auth-retry`, `@shared/crypto`,
`.../oauth/oauth-state.store`) are 1-line re-export shims pointing at
`@subsystems/auth`. Cleanup sweep to migrate imports and delete shims is a
follow-up.

**Provider-specific strategies stay in `src/modules/crm/auth/`**:
`SalesforceAuthStrategy`, `HubSpotAuthStrategy`, `StubAuthStrategy`. Each
overrides 4 hooks on `OAuth2RefreshStrategy`: `tokenEndpoint()`,
`refreshBodyExtras()`, `parseRefreshResponse()`, `buildCredentials()`.

**Findings doc** (feeds upstream `pattern-stack/codegen-patterns#59` PR when
Patterns RFC converges): `docs/gate-1-auth-extraction-findings.md`.

HubSpot env vars:
- `HUBSPOT_APP_ID`, `HUBSPOT_CLIENT_ID`, `HUBSPOT_CLIENT_SECRET`,
  `HUBSPOT_REDIRECT_URI` — OAuth credentials
- `HUBSPOT_PORTAL_ID` — captured for reference (not read at runtime)

## Jobs subsystem — standalone worker by default

Job execution runs in a **separate process** from the API (`worker.ts` at the
project root, NOT `JobWorkerModule.forRoot({ mode: 'embedded' })` in
AppModule). This is a deliberate choice after seeing embedded workers lock
up the API on stale jobs in a prior project.

**Standard split-worker topology (two processes):**
```
bun src/main.ts                                                    # API server
POOLS=events_inbound,events_change,events_outbound bun worker.ts  # worker-events
POOLS=crm_sync,crm_outbound,interactive,batch bun worker.ts       # worker-user
```

These are registered in `patterns.yaml:apps` as `worker-events` and `worker-user`.
Split is important: reserved `events_*` pools must NOT be mixed into the same
process as user pools — the bridge drain would race with user-pool workers for
wrapper claims, risking double-delivery.

**Dev fallback (single process):**
```
bun worker.ts   # no POOLS env → polls all 7 pools (3 reserved + 4 user)
```
Convenient for local dev; not production topology.

Config lives in two places that must stay in sync:
- `codegen.config.yaml: jobs` — pool definitions + `multi_tenant: true` + `worker_mode: standalone`
- `worker.ts` — `JobsDomainModule.forRoot` / `JobWorkerModule.forRoot` options

Multi-tenancy is ON (`userId` is our tenant). Every orchestrator/service call
must pass `tenantId`; missing value throws `MissingTenantIdError`.

User pools registered today:
- `crm_sync` (concurrency 4) — inbound CRM polling + entity persistence
- `crm_outbound` (concurrency 8) — outbound writes to providers
- `interactive` (20) — user-triggered work (UI exports etc.)
- `batch` (5) — default for `@JobHandler` with no pool
- Reserved `events_inbound/change/outbound` (concurrency 32 each) — bridge drain only; never target with a user `@JobHandler`

**When to revisit the embedded/standalone decision:** if deploy overhead
measurably outweighs isolation benefit (not realistic for dealbrain at
current scale) OR if a workload legitimately needs the API's NestJS
container (unlikely; handler DI works standalone).

## HubSpot Sandbox State

The connected HubSpot dev portal (`343182496`, `findtempo.co`) is seeded by
`bun scripts/hubspot-seed.ts` with the Meridian dataset:
- 1 pipeline (HubSpot default — free tier caps at 1 deal pipeline)
- 18 companies (real SaaS company names — public entities, not PII),
  44 contacts (fully fictional names at real company domains),
  22 deals partitioned via `deal_category` custom property
  (sales/prospecting/renewals/partnerships)
- 4 custom properties: `deals.meridian_custom_arr`, `deals.deal_category`,
  `companies.meridian_tier`, `contacts.engagement_source`
- ~54 deal↔company + deal↔contact associations

Seed is idempotent — rerun matches by domain/email/name. See
`.claude/skills/hubspot/SKILL.md` for the full "Current portal state"
section + `scripts/hubspot.ts` CLI usage.

**Contact data policy:** `scripts/meridian/seed-data.ts` CONTACTS are
invented — NO real executives, founders, or employees of the listed
companies. Prior revisions used real public names (ported from
`Tempo-Systems/dealbrain/scripts/salesforce/src/seed.ts` which predates
this concern); those were replaced 2026-04-20. Do NOT re-port contacts
from v1. If v1 data is ever needed as a reference, strip names before
importing. Wipe script: `bun scripts/hubspot-wipe-seeded.ts`.

## Active work — CRM Stack 3 (HubSpot adapter)

The HubSpot **auth + seed** work is done. The **adapter** (CRM Stack 3)
is scoped as a 9-child epic:
[`pattern-stack/sales-patterns-ts#1`](https://github.com/pattern-stack/sales-patterns-ts/issues/1).

HS-1 → HS-9 children track implementation of `HubSpotCrmAdapter implements
ICrmPort`, canonical model extensions (`pipelineExternalId`), mapper, sync
strategies/sinks, per-integration provider dispatch, E2E smoke, and
extraction findings.

**Architectural principle:** build HubSpot adapter standalone first (no
base class). Same pattern as Gate-1 auth — ship the second implementation
free-form, then compare side-by-side with SFDC to find what's genuinely
shared. Premature abstraction locks in first-mover assumptions. HS-9
produces the findings doc that gates any upstream extraction.

**Orchestrate handoff doc:** `docs/handoff-stack-3-hubspot-adapter.md` is
the single-entry-point summary for a fresh `/orchestrate` session.

## Active work — CRM Sync convergence on upstream subsystem (2026-04-25)

Issue #50 converges the CRM module onto the shipped sync subsystem
(`ExecuteSyncUseCase<T>` + `IChangeSource<T>` + `ISyncSink<T>` +
`PostgresCursorStore` + `SyncRunRecorderService`). Spec at
`specs/2026-04-25-converge-crm-sync-on-subsystem.md`.

**Status (2026-04-25 evening):** Phases 0, 1a, 1b, 2a all complete on
`feat/crm-sync-converge-on-subsystem` (~18 commits). Live AC#1, AC#3,
AC#4 proven against the seed HubSpot portal (no-op sync drops to 2
events: `crm_sync_started` + `crm_sync_completed`). AC#2 (cursor
survives worker restart) and AC#5 (real-change cascade) still need
proof. Phase 3 cleanup (delete legacy `SyncCrmEntitiesUseCase`,
dead-code `*-sync.sink.ts` siblings, `entity-sync-ports.ts`) still
pending. SFDC stays on legacy path — provider dispatch in
`crm-sync.factory.ts:162` only routes `hubspot-crm` to the orchestrator.

**Sibling demo:** issue #53 + branch `feat/transcript-adapter-demo`
scaffolds the same pattern for a Transcript domain (Fathom-mock
provider) to prove the convergence isn't CRM-specific. 1 commit, 55
new tests pass; pending evaluation.

**Handoff doc:** `docs/handoff-crm-sync-convergence-2026-04-25.md`
captures branch state, AC evidence, outstanding work for resuming
from a fresh session.

## Observability viewer MVP (2026-04-24) — shipped, open refinement loop

The Jobs & Events Viewer is complete at MVP. Five PRs merged (#40–#44):
A1 scaffold + theme + 7 atoms, A2 `/api/observability/events` + EventsPage,
A3 `/api/observability/jobs` + `/correlations/:rootRunId` + drawer, A4
Overview stats + per-pool gantt, rootRunId propagation through CRM sync
events. Design pass 1 followed (typography, pool palette contrast, crm_sync
pool token, gantt lane labels, empty states).

**Live routes** (`pts dev` → backend `:9100`, frontend `:4000`):

```
/overview       stats + per-pool gantt, click block → /jobs?focus=<id>
/events         domain_events paginated, filters + ?focus highlight
/jobs           job_runs paginated, filters + ?focus highlight
/pools, /bridge ComingSoon placeholders (Stack A5 / v2)
```

**Correlation drawer** mounts globally via `?corr=<rootRunId-uuid>` on any
route. Paste a UUID into the topbar search → drawer opens via URL update.

**Related upstream:** `pattern-stack/codegen-patterns#219` (design merged)
+ epic `#242` (in-flight implementation, AUDIT-1..5) introduce `tier: audit`
event classification for bridge-inert lifecycle events.

**Consumer migration plan:** `specs/2026-04-26-audit-tier-consumer-migration.md`.
Mirrors AUDIT-1..5 locally (M1..M5) so `metadata.tier` shape matches the
upstream Zod contract byte-for-byte before AUDIT-3 ships. Locked decisions:

- M1 (schema CHECK) and M3 (lifecycle stamping) ship in **one atomic PR** —
  the CHECK rejects every lifecycle insert without M3.
- **No band-aid stamps.** Lifecycle events route through `TypedEventBus`
  (registered in `generated/registry.ts` with `tier: audit`), not via a
  `metadata.tier` stamp on the raw `buildLifecycleEvent` builders. Cost is
  a `BaseService` constructor signature change; codegen-emitted services
  regenerate cleanly.
- WARN log text in M4 is **copied verbatim** from upstream §AUDIT-4 so
  cutover diff is text-identical.
- Cutover when upstream releases AUDIT-2/3: regen `generated/registry.ts`
  + `generated/bus.ts`, expect shape-identical diff, drop the
  `HAND-EXTENDED GENERATED FILE` banners.

**Handoff for continuing the refinement loop:**
`docs/handoff-design-loop-2026-04-24.md` — single entry point for a fresh
session. Open work: (a) CRM sync is not idempotent — emits ~80 events per
no-op re-sync — fix via since-cursor → fingerprint-diff → lifecycle-
suppression; (b) design loop tooling refinement (auto-audit on merge,
consolidator step between reviewer rounds, screenshot baselining).

**Port change (2026-04-24):** backend moved `9000 → 9100` because Docker
Desktop squats `:9000` on macOS. `.env` has the literal; frontend proxy
reads `$BACKEND_PORT`. OAuth redirect URIs with HubSpot/SFDC Connected
Apps are still registered on `:9000`; stop Docker Desktop or re-register
to do OAuth locally.

