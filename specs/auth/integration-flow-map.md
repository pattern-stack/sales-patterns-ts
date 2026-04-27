# Integration Auth — Flow Map (v1 reality → v2 today → #46 target)

> **Revision 2 (2026-04-26 PM):** sections 1–9 were drafted before reading
> upstream `codegen-patterns` ADR-031 + the shipped `runtime/subsystems/auth/`
> tree. ADR-031 was accepted 2026-04-20 (extracted from v2's Gate-1 work),
> three days before issue #46 was filed (2026-04-24). The subsystem
> therefore predates the v1 post-incident lessons. **Section 11 reframes
> the build accordingly.** Sections 1–9 remain as the "if we were
> greenfield" view — useful to understand what #46 prescribes — but the
> actual build sequence comes from §11.

**Status:** Working doc, not a build spec. This is the audit-first deliverable
that precedes a build spec for the centralized `IntegrationTokenService`.

**Inputs:**
- Issue [#46](https://github.com/pattern-stack/sales-patterns-ts/issues/46) — auth architecture target (six-bug post-mortem from Tempo-Systems/dealbrain#1504)
- v1 source at `/Users/dug/Projects/dealbrain/apps/backend/src/{infrastructure,domain}/integrations/`
- v1 recent merges: #1504 (auth incident), #1461/#1460/#1459 (Fathom/transcripts operational hardening)
- v2 current state under `src/subsystems/auth/` + `src/modules/integrations/` + per-adapter strategies in `src/integrations/adapters/crm/{salesforce,hubspot}/auth/`

**Goal:** make explicit every layer a credential-needing call passes through,
what state is read/written at each layer, and where v2 diverges from both v1
shipped and #46 target. Then lock the abstraction shape (DI registry, no
provider-string in shared code) before building.

---

## 1. The end-to-end flow (target shape)

```
┌──────────────────────────────────────────────────────────────────┐
│ Use case  /  query  /  event handler  /  job handler             │
│   const creds = await tokenService.getValidCredentials({         │
│     integrationId, options? })                                   │
│   await client.doThing(creds)                                    │
└─────────────────────────┬────────────────────────────────────────┘
                          │  (only the service is caller-facing)
┌─────────────────────────▼────────────────────────────────────────┐
│ IntegrationTokenService              [src/subsystems/auth/]      │
│   1. Read integration row by ID (always fresh, never trust input)│
│   2. Short-circuit: status === RequiresReauth  → throw           │
│   3. Promise-cache dedup keyed by integrationId                  │
│      Map<string, Promise<ValidatedIntegration>>                  │
│   4. Optional distributed lock (Redis SET NX EX, multi-worker)   │
│   5. needsRefresh? → strategy.refresh() → upsert via repo        │
│   6. On permanent failure → repo.markRequiresReauth + emit event │
│   7. credentials = strategy.shapeCredentials(freshIntegration)   │
│   8. Return { integration, credentials, wasRefreshed }           │
└─────────────────────────┬────────────────────────────────────────┘
                          │  (registry lookup, NOT a switch)
┌─────────────────────────▼────────────────────────────────────────┐
│ AuthStrategyRegistry          [src/subsystems/auth/runtime/]     │
│   register('salesforce-crm', strategy)                           │
│   register('hubspot-crm',    strategy)                           │
│   register('fathom',         strategy)  // future                │
│   getStrategy(provider): IAuthStrategy                           │
│   listProviders(): string[]                                      │
└─────────────────────────┬────────────────────────────────────────┘
                          │  (one strategy per provider, self-registered)
┌─────────────────────────▼────────────────────────────────────────┐
│ Concrete strategy           [src/integrations/adapters/<p>/auth/]│
│   refresh(integration): FreshTokens         // pure OAuth POST   │
│   shapeCredentials(integration): Credentials // wire format      │
│   isExpired(integration): boolean           // overridable proxy │
│   No DB writes. No status mutation. No registry lookups.         │
└─────────────────────────┬────────────────────────────────────────┘
                          │  (uses encrypted-at-rest IntegrationRepository)
┌─────────────────────────▼────────────────────────────────────────┐
│ IntegrationService + IntegrationRepository                       │
│   Encrypted storage (AES-256-GCM via IEncryptionKey)             │
│   updateStatus / upsertTokens / markRequiresReauth               │
│   findByIdDecrypted (internal-only, returns plaintext)           │
└──────────────────────────────────────────────────────────────────┘
```

**Parallel surface — provider HTTP clients:**

```
┌──────────────────────────────────────────────────────────────────┐
│ BaseProviderClient                                               │
│   constructor(token, refreshCallback?)                           │
│   request(): try → if 401 && refreshCallback → token=cb() → retry│
│   Inherited rate-limit + 429/Retry-After/ratelimit-reset parsing │
└──────────────────────────────────────────────────────────────────┘
        ▲                                            ▲
        │                                            │
   SalesforceClient                            HubSpotClient
   (subclass, supplies authScheme + baseUrl)   (same)
```

The use case wires `refreshCallback = () => tokenService.forceRefresh(integrationId)`.
That keeps reactive-401 recovery generic at the base, not per-provider.

**Parallel surface — proactive refresh:**

```
┌──────────────────────────────────────────────────────────────────┐
│ TokenRefreshScheduler            [jobs subsystem cron handler]   │
│   Runs every N minutes                                           │
│   integrationRepository.findExpiringWithin(window)               │
│   For each: enqueue RefreshIntegrationTokenJob(integrationId)    │
└─────────────────────────┬────────────────────────────────────────┘
                          │  (jobs subsystem, crm_outbound or new auth_refresh pool)
┌─────────────────────────▼────────────────────────────────────────┐
│ RefreshIntegrationTokenJob handler                               │
│   tokenService.forceRefresh(integrationId)                       │
│   ⤷ goes through the same dedup + lock + strategy path           │
│   ⤷ permanent failure → status: RequiresReauth + event           │
└──────────────────────────────────────────────────────────────────┘
```

This is the **missing piece in v1 entirely** — v1 only refreshes lazily on
read or reactively on 401. Proactive scheduled refresh smooths the failure
mode where a long-idle integration's first call after token expiry is
synchronous on the user's request path.

---

## 2. Layer-by-layer: what state reads/writes happen

| Layer | Reads | Writes | Side effects |
|---|---|---|---|
| Use case | nothing about auth | nothing about auth | calls `tokenService.getValidCredentials` |
| `IntegrationTokenService` | `integrationRepository.findByIdDecrypted` | `integrationRepository.updateStatus` (only on permanent fail) | emits `IntegrationReauthRequired` event; manages in-process promise cache; optional Redis lock |
| `AuthStrategyRegistry` | in-memory `Map<provider, strategy>` | (registration only at bootstrap) | none |
| Strategy | `integration` arg fields | nothing | HTTP POST to provider's token endpoint |
| `IntegrationService.upsertTokens` | (called by service after strategy.refresh) | `integrationRepository.upsert` | re-encrypts new tokens via `IEncryptionKey` before persist |
| `BaseProviderClient` | `token` field | mutates own `token` field on 401-retry | calls injected `refreshCallback` |
| `TokenRefreshScheduler` | `integrationRepository.findExpiringWithin` | nothing directly | enqueues jobs |
| `RefreshIntegrationTokenJob` | nothing | (delegates to tokenService.forceRefresh) | propagates dedup + lock + status writes via service |

**Single-writer rule:** only `IntegrationTokenService` writes
`integration.status`. Only `IntegrationService.upsertTokens` writes the
token columns. Strategies are pure. Use cases call the service.

---

## 3. State model (the row)

v1 `Integration` entity columns (74L, mostly v1-shaped):
```
id, userId, provider, providerUserId
accessToken, refreshToken, scopes, tokenExpiresAt
instanceUrl, externalTeamId
metadata
authLevel ('user' | 'org')
authMethod ('oauth2' | 'connected_app' | 'api_key' | 'no_expire' | 'internal' | …)
syncStyle  (operational hint, not auth-critical)
status (Connected | RequiresReauth | Disconnected | …)
createdAt, updatedAt
```

v2 `entities/integration.yaml` columns today:
```
user_id
provider (enum: salesforce-crm, hubspot-crm)
external_account_id
access_token, refresh_token, expires_at
provider_metadata
behaviors: timestamps, soft_delete, user_tracking
```

**v2 gaps to close vs v1 + #46:**

| v1 / #46 has | v2 missing | Why it matters |
|---|---|---|
| `status` enum (`connected`, `requires_reauth`, …) | absent | Without this, the service can't short-circuit re-auth and there's no signal for the UI's "reconnect" prompt |
| `auth_level` ('user'/'org') | absent | Slack-style workspace-scoped tokens vs user-scoped; affects who-can-invoke logic |
| `auth_method` ('oauth2'/'connected_app'/'api_key'/'no_expire') | absent | Strategy registration could key off `(provider, auth_method)` for variants (Gong OAuth vs Gong API key) |
| `instance_url` | folded into `provider_metadata` | Per-customer base URL (SFDC, Gong) — first-class enough to be a column, not a metadata key |
| `provider_user_id` | only `external_account_id` | Captured at connect time; useful for canonical identity mapping |
| `scopes` | absent | Audit + scope-drift detection ("token has fewer scopes than current code expects") |
| `revision` (counter) | absent | #46's prescription to kill stale-closure bugs (Bug 4); increment on every token write |
| `last_refreshed_at` | absent | Operational visibility; enables "fresh ≥ expires_at - jitter" check independent of `tokenExpiresAt` |
| `external_team_id` | absent | Workspace identity for org-level auth (Slack, HubSpot portal) |

**Decision needed before build:** which of these are v1-historical-baggage
vs genuinely useful for v2's reduced provider surface (CRM-first). Minimum
worth adding **today** based on #46 alone:
- `status` enum (required for the central single-writer rule)
- `revision: integer` (kills stale-closure class)
- `auth_method: enum` (registry key)
- `last_refreshed_at: datetime` (operational + dedup tie-breaker)
- `scopes: string[]` (audit; cheap)

---

## 4. Refresh-management timeline (what fires when)

**(a) Lazy / on-demand** — caller asks for credentials, token is past TTL
```
use case → service.getValidCredentials(id)
  → lookup row, isExpired(row) === true
  → check promise cache; miss → register inflight Promise
  → strategy.refresh() → upsertTokens → release Promise
  → return fresh credentials
Concurrent caller (mid-refresh): hits the cached Promise, gets same result.
```

**(b) Reactive 401** — token was valid by clock but provider revoked
```
client.request() → 401
  → if refreshCallback supplied → callback() = service.forceRefresh(id)
  → service forceRefresh bypasses isExpired; promise-cache still applies
  → strategy.refresh() → upsertTokens
  → client retries with new token
  → if 401 again → propagate (do not loop)
```

**(c) Proactive scheduled** — cron walks the table for soon-to-expire
```
@Cron('*/5 * * * *') TokenRefreshScheduler.tick()
  → repo.findExpiringWithin(now + 10min, status === Connected)
  → for each id, jobs.enqueue('auth.refresh', { integrationId })
  → handler calls service.forceRefresh(id) → same dedup path
```

(c) is the new piece. v1 doesn't have it; #46 implies but doesn't mandate
it. Practical reason to add it: when a worker process picks up a job hours
after a user's token quietly expired, you want the refresh to have already
happened during a quiet window, not synchronously on the user's first
request after expiry. Also gives the system a place to detect
provider-side revocation (refresh fails server-side without any user
traffic — UI can show "reconnect" before the user is mid-task).

**Pool for (c):** add `auth_refresh` (concurrency 4) — separate from
`crm_outbound` so a refresh storm can't starve outbound writes.

---

## 5. Error model (two-dimensional, per #46 §Bug 3)

```ts
type RefreshFailureKind =
  | 'transient'        // network blip, 5xx, timeout — retry
  | 'invalid_grant'    // refresh token revoked / expired — reauth
  | 'invalid_client'   // app credentials invalid — operator alert, NOT user-fixable
  | 'revoked'          // user revoked at provider — reauth
  | 'rate_limited'     // 429 on token endpoint — retry with backoff
  | 'misconfig';       // local config gap (no client_secret, etc.) — operator

class TokenRefreshError extends Error {
  constructor(
    readonly kind: RefreshFailureKind,
    readonly integrationId: string,
    readonly provider: string,
    readonly cause?: unknown,
  ) { super(`token refresh failed: ${kind}`); }

  get retryable(): boolean {
    return ['transient', 'rate_limited'].includes(this.kind);
  }

  get name(): string {
    // BullMQ shim: name === 'UnrecoverableError' short-circuits retries
    return this.retryable ? 'TokenRefreshError' : 'UnrecoverableError';
  }
}
```

**Mapping to status writes (the single-writer rule):**
- `kind: invalid_grant | revoked` → service writes `status: RequiresReauth`,
  emits `IntegrationReauthRequired { integrationId, provider, reason: kind }`
- `kind: invalid_client | misconfig` → status stays `Connected`, emits
  `IntegrationConfigError` (operator-paged event, not user-paged)
- `kind: transient | rate_limited` → no status write, error propagates with
  `retryable: true` so jobs retry, sync sees 1 error not N

---

## 6. Mapping v2 today → target

**v2 has (well-shaped):**
- `IAuthStrategy` port at `src/subsystems/auth/protocols/auth-strategy.ts` —
  but its surface is `resolve(integrationId, opts) → CrmCredentials`. That
  conflates refresh + shape (Bug 5 in #46).
- `OAuth2RefreshStrategy` abstract template-method base — strategies
  override `tokenEndpoint()`, `refreshBodyExtras()`, `parseRefreshResponse()`,
  `buildCredentials()`. Good shape; close to target.
- `EnvEncryptionKey` (AES-256-GCM at rest) — usable as-is.
- `IntegrationService.findByIdDecrypted` — internal-only path for the
  strategy to read plaintext. Good.
- `withAuthRetry` (the equivalent of v1's reactive 401 handling) — but
  pegged to `SalesforceSessionExpiredError` (acknowledged TODO).

**v2 needs to add:**
1. `IntegrationTokenService` (does not exist) — the centralized facade per
   #46. Owns the promise cache, the `forceRefresh` method, the status
   single-writer, the `getValidCredentials` 2-step composition.
2. `AuthStrategyRegistry` — replace the per-adapter direct DI shape with a
   provider-agnostic registry. **No provider strings in `src/subsystems/auth/`** —
   keys come from adapters at module bootstrap.
3. Split `IAuthStrategy.resolve` into two methods: `refresh(integration) → FreshTokens`
   and `shapeCredentials(integration) → Credentials`. The single conflated
   `resolve` is exactly Bug 5.
4. Mid-flight 401 hook on a `BaseProviderClient` — not yet present in v2;
   each adapter's HTTP client is bespoke. (Salesforce adapter has one
   shape, HubSpot adapter has another.)
5. `TokenRefreshScheduler` + `RefreshIntegrationTokenJob` — new pool
   `auth_refresh`, cron-driven proactive refresh.
6. Schema additions on `entities/integration.yaml` (status, revision,
   auth_method, last_refreshed_at, scopes — see §3).
7. Two-dim error model — replace `IntegrationBrokenError` (current single
   marker) with `TokenRefreshError(kind, integrationId, provider)`.
8. Lint rule: forbid use cases / handlers from importing `IAuthStrategy` or
   calling `authStrategy.resolve` directly. Only `IntegrationTokenService`
   may. (Implementation: ESLint custom rule or `dependency-cruiser` config.)

**v2 must change (breaking the existing surface):**
- `withAuthRetry` becomes `tokenService.withFreshCredentials(id, fn)` —
  generic over provider, sees 401 via the `BaseProviderClient` retry hook,
  not via `SalesforceSessionExpiredError instanceof` checks.
- Per-adapter `*-auth.strategy.ts` files lose the `resolve()` method and
  expose `refresh()` + `shapeCredentials()` only. The registry assembles
  them at bootstrap.

---

## 7. Provider abstraction: the DI shape

**Rule (matches user's "no provider stuff in shared files"):**

```
src/subsystems/auth/                 ← zero provider names anywhere
  protocols/
    auth-strategy.ts                 ← refresh + shapeCredentials, generic
    auth-strategy-registry.ts        ← Map<string, IAuthStrategy>
    token-refresh-error.ts           ← two-dim error model
  runtime/
    integration-token.service.ts     ← the central facade
    base-provider.client.ts          ← inherited 401 retry, rate-limit
    oauth2-refresh.strategy.ts       ← abstract base for OAuth2 strategies
    token-refresh-scheduler.ts       ← @Cron handler, enqueues jobs
    refresh-integration-token.job.ts ← job handler
  backends/
    encryption-key/env.ts
    oauth-state-store/in-memory.ts

src/integrations/adapters/crm/salesforce/auth/
  salesforce-auth.strategy.ts        ← extends OAuth2RefreshStrategy
  salesforce-auth.module.ts          ← imports AUTH_STRATEGY_REGISTRY,
                                       calls registry.register('salesforce-crm', this)

src/integrations/adapters/crm/hubspot/auth/
  hubspot-auth.strategy.ts
  hubspot-auth.module.ts             ← same self-registration pattern
```

**No central edit when adding a provider.** The new adapter's module
`OnModuleInit { registry.register(PROVIDER_KEY, this.strategy) }` and that's
the only wiring. `IntegrationTokenService` takes only the registry as a
provider-related dependency. This is the shape of v1's
`provider-registry.ts:1-26` generalized — same pattern, applied to auth
strategies instead of ports.

---

## 8. Open questions to resolve before writing the build spec

1. **Distributed lock — Redis now or skip until multi-worker?** Current dev
   topology has 2 workers (`worker-events`, `worker-user`). In-process
   promise cache is per-worker. Without a distributed lock, two workers
   can race on the same integration. Vote: skip in v1 build, but design
   the service so the lock is a `IRefreshLock` port with a no-op default
   backend, and a Redis backend ships in a follow-up. Keeps the door open.

2. **Should auth strategies be NestJS providers or plain classes?** v1 has
   them as plain classes constructed inside `buildStrategyMap`. v2 has them
   as NestJS `@Injectable()`. NestJS providers compose better with the
   self-registration pattern (`OnModuleInit` hook), but introduce DI
   coupling between adapter modules and the auth subsystem. Keep
   `@Injectable()` — adapter modules import the auth subsystem module
   anyway.

3. **Scheduler: jobs subsystem cron or `@nestjs/schedule`?** The events/jobs
   subsystem doesn't yet expose cron. `@nestjs/schedule` is a quick win
   (`@Cron` decorator). Add cron to the jobs subsystem upstream later if
   we want unified scheduling visibility in the observability dashboard.
   Vote: `@nestjs/schedule` for now; revisit when the jobs subsystem
   adds cron primitives.

4. **Schema migration: in same PR or separate?** Adding 5 columns to
   `integration` (status, revision, auth_method, last_refreshed_at, scopes)
   wants a migration. Option A: one PR with schema + service. Option B:
   schema first PR, service second. Vote: A — the columns and the service
   that writes them ship together; isolated schema-only PR has nothing
   actually reading the new columns.

5. **Is `auth_refresh` worth a dedicated pool, or fold into `crm_outbound`?**
   Refresh storms shouldn't starve writes; separate pool defends that.
   But pools cost a worker process slot. Vote: add the pool config but
   leave it unrouted by default — wire when a real refresh storm shows up
   in observability.

6. **Lint rule: ESLint or `dependency-cruiser`?** ESLint custom rule = more
   work, integrates with existing tooling. `dependency-cruiser` = config
   file, faster to set up, runs in CI. Vote: `dependency-cruiser` —
   "module X may not import module Y" is its sweet spot.

7. **Where do connect / OAuth-callback use cases live now?** Today at
   `src/integrations/adapters/crm/{salesforce,hubspot}/auth/*-oauth.use-case.ts` —
   each adapter owns its OAuth dance. Should they move under the auth
   subsystem (generic `HandleOAuthCallbackUseCase` parameterized by
   strategy)? Vote: leave per-adapter for now — OAuth callbacks have
   provider-specific quirks (state shape, redirect URI registration,
   error code parsing) that resist generalization until ≥3 implementations
   exist. Build-first-extract-later, same principle as Gate-1.

---

## 9. What a build spec out of this looks like

**Suggested issue/spec sequence (one PR each, dependency-ordered):**

1. **Schema additions** (`integration.yaml` + migration) — adds `status`,
   `revision`, `auth_method`, `last_refreshed_at`, `scopes`. Backfills
   existing rows: status='connected', revision=0, auth_method='oauth2'.
2. **Two-dim error model** — `TokenRefreshError(kind, ...)`, replace
   `IntegrationBrokenError` callsites. Pure refactor, no behavior change.
3. **`AuthStrategyRegistry` + strategy method split** — split
   `resolve()` into `refresh()` + `shapeCredentials()`. Migrate SFDC +
   HubSpot strategies. Adapter modules self-register at `OnModuleInit`.
4. **`IntegrationTokenService`** — promise-cache dedup, single-writer
   status, `getValidCredentials` (2-step), `forceRefresh`,
   `withFreshCredentials(id, fn)`. Replaces `withAuthRetry` callsites.
5. **`BaseProviderClient`** with inherited 401 retry hook. Migrate
   SFDC + HubSpot HTTP clients to subclass. The refresh callback is
   wired by the use case via `tokenService.forceRefresh`.
6. **Proactive refresh** — `TokenRefreshScheduler` (cron) +
   `RefreshIntegrationTokenJob`. `auth_refresh` pool config.
7. **Lint rule** — `dependency-cruiser` config: use-cases / handlers may
   not import `IAuthStrategy`.
8. **Distributed lock port + no-op backend** — `IRefreshLock` interface
   defaulted to in-process; Redis backend deferred.

Each step is independently mergeable and validated by the next step
exercising it. Step 4 is the cathedral PR; steps 1–3 are setup that lets
step 4 ship cleanly.

---

## 10. Cross-references

- **#46 ←** target architecture (this doc operationalizes it).
- **specs/2026-04-25-converge-crm-sync-on-subsystem.md** — the sync
  subsystem this auth work plugs into (sync sinks call `tokenService`).
- **docs/gate-1-auth-extraction-findings.md** — what was learned hoisting
  `OAuth2RefreshStrategy` from SFDC to a shared base. The same
  build-first-extract-later principle applies here: ship the centralized
  service for SFDC + HubSpot, validate, then upstream to `@pattern-stack/codegen`.
- **#53 / `feat/transcript-adapter-demo`** — the demo's `apiToken: 'mock'`
  becomes the proving ground for a third (non-CRM) provider entering the
  registry. Don't block on this; transcripts ship on stub auth and adopt
  the new service in a follow-up PR.
- **v1 PRs to mine for shipped fixes:** Tempo-Systems/dealbrain#1504
  (Bug 1–6 implementation reference), #1459 (Fathom rate-limit + headers
  parsing patterns), #1460 (per-page cursor durability — feeds the
  scheduler design), #1461 (batched DB work — feeds the refresh-storm
  pool decision).

---

## 11. REVISION — Upstream ADR-031 already exists; reframe the build

### 11.1 What's already shipped upstream (`codegen-patterns@HEAD`)

`runtime/subsystems/auth/` (PR-merged sometime between v0.4.6 and the
current `d846b0b` HEAD; ADR accepted 2026-04-20) contains:

```
auth.module.ts                 // forRoot({ encryptionKey, oauthStateStore })
auth.tokens.ts                 // ENCRYPTION_KEY, OAUTH_STATE_STORE,
                               // AUTH_INTEGRATION_READER, AUTH_INTEGRATION_TOKEN_WRITER
protocols/
  auth-strategy.ts             // IAuthStrategy.resolve(integrationId, opts)
                               //   → AuthCredentials  (single-method contract)
  encryption-key.ts
  oauth-state-store.ts
  integration-store.ts         // IIntegrationReader, IIntegrationTokenWriter
                               // DecryptedIntegration, IntegrationTokenUpdate
runtime/
  oauth2-refresh.strategy.ts   // abstract base, 4 hooks + 2 constants
  integration-broken.error.ts
  session-expired.error.ts     // duck-typed marker (kills instanceof footgun)
  with-auth-retry.ts           // resolve → run → 401? → forceRefresh → retry
backends/
  encryption-key/env.ts        // AES-256-GCM
  oauth-state-store/in-memory.ts
```

**Three architectural choices upstream made that change our build:**

1. **No central `IntegrationTokenService`.** Each `IAuthStrategy` *is* the
   entry point. The base class `OAuth2RefreshStrategy.resolve()` does
   read → expiry-check → refresh → persist → shape, end-to-end.
2. **No registry.** ADR-031 §"Alternatives Considered" explicitly rejects
   it: *"Adapters inject `SALESFORCE_AUTH_STRATEGY` directly; a registry
   would just rename that token without changing what the adapter looks
   up."* The argument is sound when the **adapter** is the caller.
3. **Single-method `IAuthStrategy.resolve()`** with a `buildCredentials()`
   hook called on **both** the cache-hit path and the post-refresh path
   inside the base. This structurally enforces the property #46 wanted
   the 2-method split to enforce — *no caller can ever skip credential
   shaping* — without exposing a 2-method API the caller could mis-use.
   Upstream's design is arguably better than #46's prescription.

### 11.2 Where the upstream subsystem genuinely doesn't reach

These are concerns the subsystem deliberately punts to the consumer (or
hasn't addressed yet — ADR-031 was written from Gate-1 evidence, before
the v1 Fathom incident):

| Concern | Why upstream doesn't cover it | Where it belongs |
|---|---|---|
| Promise-cache dedup keyed by `integrationId` | Subsystem doesn't know about cross-caller coordination; each `resolve()` call POSTs to the token endpoint independently | **Consumer facade** above `IAuthStrategy` |
| Provider dispatch by `integration.provider` | Adapter-direct injection model assumes caller knows which provider; doesn't fit a generic "give me creds for integration X" facade | **Consumer registry** keyed off `integration.provider` |
| Status lifecycle (`RequiresReauth`) writes | No `IIntegrationStatusWriter` port exists; subsystem only persists tokens | **Consumer facade** catches `IntegrationBrokenError`, writes status |
| Proactive refresh scheduling | Out of scope for an auth port | **Consumer cron + job** |
| Two-dimensional error taxonomy (`kind` × `retryable`) | `IntegrationBrokenError` is shallow on purpose (ADR-031 §Negative) | **Consumer error class** wrapping `IntegrationBrokenError` |
| Mid-flight 401 retry on the HTTP client | Not the auth subsystem's job; HTTP base is a separate concern | **`BaseProviderClient` we build locally** |
| Distributed lock for multi-worker dedup | Out of scope for v1 of subsystem | **Consumer port + Redis backend** |
| Adaptive rate-limit pacing (`ratelimit-*` headers) | Not the auth subsystem's job | **`BaseProviderClient` we build locally** |
| Lint rule "use cases may not import `IAuthStrategy`" | Repo-policy concern | **Consumer `dependency-cruiser` config** |

**Reframe:** the build is no longer "construct `IntegrationTokenService`
from scratch using #46 as canonical." It's:
1. **Adopt upstream `runtime/subsystems/auth/` as the foundation** — converge
   v2's local `src/subsystems/auth/` to the upstream surface (it's
   already 90% the same shape; the diff is `integration-store.ts` ports
   that v2 doesn't have yet).
2. **Build `IntegrationTokenService` as a CONSUMER FACADE above the
   subsystem**, addressing the gaps in the table above.
3. **Validate against SFDC + HubSpot + (eventually) transcripts.**
4. **Gate-2 findings doc** → upstream "Auth subsystem Phase 2 — central
   facade, registry, status lifecycle, dedup."

### 11.3 v1 patterns to actively improve in v2 (beyond #46's six bugs)

Reading v1's `IntegrationTokenService` (247L) and `OAuth2Strategy` (142L)
side-by-side with upstream and #46, here's what's worth fixing **on top
of** the #46 list — areas where v1 wasn't gold-standard:

1. **Strategy writes to the integrations table directly**
   (v1 `oauth2.strategy.ts:117-127` calls `integrationRepository.upsert`).
   Strategies should be pure OAuth POST + parse; persistence belongs to
   the writer port. *Already fixed in upstream's `IIntegrationTokenWriter`
   contract; just don't regress.*
2. **`IAuthStrategy.resolveUserId(integration, metadata)`** (v1 line 15)
   — strategies shouldn't know about user resolution. v1 needed it for
   OAuth callback flows; upstream dropped it. *Don't port it.*
3. **`isExpired()` exposed on the strategy interface** (v1 line 19) —
   provider-specific expiry math leaks into the public contract. Upstream
   makes it a private helper inside `OAuth2RefreshStrategy` with a
   built-in 5-minute safety window. *Adopt upstream.*
4. **Cliff-edge expiry check** (v1 `tokenExpiresAt < new Date()`) — refresh
   triggered exactly at expiry, no safety window. Upstream's 5-min window
   eliminates the race where the token expires mid-request. *Adopt upstream.*
5. **No revision counter on the integration row** — v1 has no way to
   detect that another worker rotated the row since you read it. Two
   refreshers can clobber each other's writes. Adds a `revision`
   integer; writer port does `UPDATE … WHERE id = ? AND revision = ?`.
   (#46 Bug 4 calls this out; upstream doesn't address it yet — ours to
   build, ours to upstream later as `IIntegrationTokenWriter.persistRefresh`
   gaining a `revision` arg.)
6. **`base-provider.client.ts` rate-limit is interval-only** (v1 line 25)
   — fires at 334ms intervals, ignores `ratelimit-remaining` /
   `ratelimit-reset`. v1 PR #1459 was the Fathom hardening for this.
   v2 base client should be **adaptive from the start**: parse the
   headers on every response, slow down as `ratelimit-remaining`
   approaches 0, sleep until `ratelimit-reset` on 429.
7. **`base-provider.client.ts` has no inherited 401 retry** — v1 built
   it per-provider (Fathom client custom code), which created Bug 4's
   stale-closure class. v2 base client takes a `refreshCallback` and
   does the retry once-only at the base, exactly as #46 prescribes.
8. **No request-level metrics** — v1 logs at debug. v2 base client
   should emit observability events (success/fail/rate-limited/refresh)
   so the dashboard sees per-integration health without opt-in
   instrumentation per provider.
9. **No promise TTL / `AbortController`** — even with a service-layer
   promise cache, a hung refresh (HTTP timeout missed) leaves the
   in-flight Map entry pinned forever. v2 must wrap each promise with
   an `AbortController` + 30s timeout (HTTP timeout + DB upsert
   margin), and remove the entry on both success and timeout.
10. **N hand-rolled `connect-*-integration.use-case.ts`** (v1: 7 files,
    one per provider) — almost entirely OAuth-callback boilerplate
    with provider-specific state shape + token endpoint. v2 generic
    `HandleOAuthCallbackUseCase<TConfig>` parameterized by a
    `IOAuthClientConfig` (token endpoint, client_id, client_secret,
    state shape, scope claim parser). Per-provider files become 30L
    config objects.
11. **`integration.metadata` is an unstructured JSON bag** (v1) — every
    provider stuffs different shapes in it. v2: lift the high-traffic
    fields (`instance_url`, `external_team_id`, `provider_user_id`,
    `scopes`) to first-class columns; reserve `provider_metadata` for
    truly per-provider extras. Already in §3 of this doc.
12. **No backoff on refresh failures** — v1 marks `RequiresReauth` and
    propagates. If the failure is transient (provider 5xx), v1 wastes
    a reauth state on a temporary glitch. v2's two-dim error model:
    `kind: 'transient' | 'rate_limited'` retries with exponential
    backoff inside the job; only `kind: 'invalid_grant' | 'revoked'`
    flips status.
13. **`withValidCredentials` lives on the service** (v1 line 93) — a
    method on a stateful injectable that wraps a closure. Cleaner as a
    free function `withFreshCredentials(strategy, id, fn)` taking the
    facade as an arg. Upstream's `withAuthRetry` is already this shape.
    *Adopt upstream's free-function shape.*
14. **No reauth notification UX hook** — v1 marks status, the next
    user sync sees the bad state. No proactive UI signal. v2 facade
    emits `IntegrationReauthRequired` event; the dashboard / a future
    notification subsystem subscribes and prompts the user.
15. **No per-integration request budget / concurrency cap** — v1 lets
    every job try to use the same integration in parallel. Some
    providers (Gong) have per-customer concurrency limits that 429
    immediately. v2 base client + a `IIntegrationConcurrencyLimit`
    port (deferred — flag as future).

### 11.4 Revised build sequence (replaces §9)

Each PR is independently mergeable. SFDC + HubSpot validate at every
step.

```
1.  Adopt upstream auth subsystem
    ├── Bump @pattern-stack/codegen to a version with runtime/subsystems/auth/
    ├── Replace src/subsystems/auth/* with re-exports from upstream
    ├── Implement IIntegrationReader + IIntegrationTokenWriter as adapters
    │   over IntegrationService (already has findByIdDecrypted)
    └── Wire AuthModule.forRoot in AppModule

2.  Schema additions to entities/integration.yaml
    ├── status (enum: connected | requires_reauth | disconnected)
    ├── revision (int, default 0; bumped on every token write)
    ├── auth_method (enum: oauth2 | connected_app | api_key | no_expire)
    ├── last_refreshed_at (datetime)
    ├── scopes (string[])
    ├── instance_url (string, nullable) — promote from provider_metadata
    ├── external_account_id stays
    └── Migration backfills: status=connected, revision=0, auth_method=oauth2

3.  Two-dimensional error model
    ├── TokenRefreshError(kind, integrationId, provider, cause?)
    │   wraps IntegrationBrokenError from the subsystem
    ├── name shim for BullMQ (UnrecoverableError when !retryable)
    └── Replace IntegrationBrokenError throw sites in adapters

4.  AuthStrategyRegistry (consumer-side, NOT in subsystem)
    ├── src/modules/integrations/runtime/auth-strategy.registry.ts
    ├── AUTH_STRATEGY_REGISTRY symbol + provider
    ├── SalesforceModule + HubSpotModule self-register at OnModuleInit
    └── Existing per-adapter direct injection stays — registry is additive

5.  IntegrationTokenService (THE central facade)
    ├── src/modules/integrations/integration-token.service.ts
    ├── Promise-cache dedup keyed by integrationId (Map + AbortController + 30s TTL)
    ├── getValidCredentials(integrationId, opts?) → AuthCredentials
    │   └── reads via IIntegrationReader, dispatches via registry,
    │       calls strategy.resolve(), catches IntegrationBrokenError
    │       → writes status + emits IntegrationReauthRequired
    ├── forceRefresh(integrationId) → AuthCredentials
    ├── withFreshCredentials(integrationId, fn) → T
    │   (replaces withAuthRetry + crm/use-cases/with-auth-retry.ts)
    └── Single-writer rule for integration.status enforced by service

6.  BaseProviderClient + adapt SFDC/HubSpot HTTP clients
    ├── src/integrations/runtime/base-provider.client.ts (NOT in subsystem yet)
    ├── inherited 401 retry-once via injected refreshCallback
    ├── adaptive rate-limit pacing (ratelimit-remaining / ratelimit-reset)
    ├── 429 with Retry-After / ratelimit-reset fallback
    ├── Emits per-request observability events
    └── Migrate SFDC + HubSpot HTTP layer to subclass

7.  Proactive refresh scheduler + job
    ├── New pool: auth_refresh (concurrency 4)
    ├── @nestjs/schedule cron, every 5 minutes
    ├── repo.findExpiringWithin(now + 10min, status=connected)
    ├── enqueue RefreshIntegrationTokenJob(integrationId)
    └── Handler delegates to tokenService.forceRefresh

8.  Lint rule + tests
    ├── dependency-cruiser: src/modules/!integrations/** may not import
    │   src/subsystems/auth/protocols/auth-strategy
    ├── Integration tests: SFDC + HubSpot both go through the facade
    └── Service unit tests: dedup, status writes, error mapping

9.  IRefreshLock port + no-op backend (Redis backend deferred)
    ├── Defines the seam for multi-worker safety
    └── In-process default; Redis impl is a 50L follow-up

10. Generic OAuth callback use case
    ├── HandleOAuthCallbackUseCase<TConfig>
    ├── Per-provider files become config objects (token endpoint,
    │   client_id, scope parser, state shape)
    └── Migrate SFDC + HubSpot connect flows
```

### 11.5 Upstream feedback loop

What we'll send back to `codegen-patterns` once Phase 2 settles:

- **ADR-032** (proposed name): "Auth subsystem Phase 2 — facade,
  registry, status lifecycle." Cites Gate-2 evidence from this build.
- **`IIntegrationStatusWriter` port** in `protocols/integration-store.ts`
  so the subsystem can write status without owning the integrations
  table.
- **`IIntegrationTokenWriter.persistRefresh` gains a `revision` arg**
  for optimistic locking. Backwards-compatible (optional).
- **`IntegrationTokenService` as a `runtime/integration-token.service.ts`**
  built on the existing ports — the consumer facade made canonical.
- **`BaseProviderClient` as a separate `runtime/subsystems/http/`
  subsystem** (probably its own ADR — HTTP client concerns aren't
  strictly auth).
- **Two-dim error model** — promote `TokenRefreshError(kind)` into the
  subsystem.

This is the same Gate-1 → upstream pattern the user has already
validated three times (auth Gate-1, sync subsystem extraction,
transcripts demo). The risk is well-understood; the win is high.

### 11.6 Open questions (revising §8)

§8.1 (distributed lock): unchanged — port + no-op default.
§8.2 (NestJS providers): unchanged — keep `@Injectable()`.
§8.3 (scheduler): unchanged — `@nestjs/schedule`.
§8.4 (schema migration): unchanged — atomic with service.
§8.5 (`auth_refresh` pool): unchanged — separate, defends against storms.
§8.6 (lint rule): unchanged — `dependency-cruiser`.
§8.7 (connect use cases): **revised** — generic `HandleOAuthCallbackUseCase`
  is now in scope as build step 10 (was deferred). Cheap once the registry
  exists; the only per-provider state is config.

**New questions raised by upstream context:**

§11.6.A — **Do we converge `src/subsystems/auth/` to upstream first, or
in parallel with the facade?** Vote: **first** (build step 1). The
facade's contracts depend on the upstream-shaped `IIntegrationReader` /
`IIntegrationTokenWriter` ports; converging first keeps step 5 from
having to refactor twice.

§11.6.B — **Should the registry live in `src/modules/integrations/` or
`src/subsystems/auth/`?** Vote: **`src/modules/integrations/`** for now.
ADR-031 explicitly rejected the registry upstream; we're building it as
consumer code. When Gate-2 evidence is in hand, propose moving it
upstream as part of Phase 2.

§11.6.C — **Where does `BaseProviderClient` live?** v1 puts it under
`integrations/clients/`. v2 has no equivalent yet. Vote:
`src/integrations/runtime/base-provider.client.ts` — sibling of the
existing `src/integrations/adapters/` tree. Future upstream candidate
as a separate `runtime/subsystems/http/` subsystem.

§11.6.D — **Strategy `OnModuleInit` self-registration vs. explicit
registration in AppModule?** Vote: `OnModuleInit` — adding a provider
should be one new module file, not edits to AppModule.

§11.6.E — **How does the facade detect provider for a given
`integrationId`?** Reads the row first via `IIntegrationReader`, then
dispatches by `integration.provider` to the registry. Cost: one extra
DB read per call. Win: caller never has to know provider. The promise
cache amortizes the read for concurrent callers.

