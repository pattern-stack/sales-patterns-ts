# HubSpot Integration + Auth Subsystem Extraction (Gate-1 Unblock for codegen-patterns #59)

**Date:** 2026-04-20
**Status:** Execution
**Supersedes:** none — new work
**Upstream:** `pattern-stack/codegen-patterns` issue #59
**Unblocks:** Gate 1 of #59 (second-consumer validates `IAuthStrategy` shape)

---

## Goal

Ship HubSpot as the **second `IAuthStrategy` consumer** and produce the extraction evidence codegen-patterns #59 is gated on. Specifically:

1. Extract generic OAuth2 refresh-token logic from `SalesforceAuthStrategy` into a reusable `OAuth2RefreshStrategy` base class.
2. Re-express SFDC strategy as a thin subclass (zero behavior change, all tests green).
3. Implement `HubSpotAuthStrategy` as a second subclass against HubSpot's real OAuth endpoint.
4. Wire a HubSpot OAuth controller + minimal REST client to prove the full flow.
5. Hoist generic auth primitives (`IAuthStrategy`, `OAuth2RefreshStrategy`, `withAuthRetry`, `IEncryptionKey`, `EnvEncryptionKey`) from `src/modules/crm/auth/` → `src/subsystems/auth/` — mirrors sync-engine Phase 2a. Provider-specific strategies stay in the CRM module.
6. Write a Gate-1 findings doc that drops straight into the upstream PR narrative when #59 is picked up.

## Non-goals

- **Full HubSpot CRM adapter (`ICrmPort` impl)** — that's a different gate (sync subsystem extraction, separate from #59). This spec covers auth only, plus just enough REST client to prove a real API call works.
- **Seed Meridian data into HubSpot** — user will click Install → approve → then run the sync. Data seeding is a separate follow-up.
- **Canonical model mapping for HubSpot records** — belongs with the CRM adapter work.

---

## Research summary

### SFDC vs HubSpot OAuth2 refresh flow

| Concern | SFDC | HubSpot |
|---------|------|---------|
| Token endpoint | `https://{authDomain}/services/oauth2/token` | `https://api.hubapi.com/oauth/v1/token` (fixed) |
| Refresh body: `grant_type` | `refresh_token` | `refresh_token` |
| Refresh body: `client_id`, `client_secret`, `refresh_token` | required | required |
| Refresh body: `redirect_uri` | not required | **required** |
| Response shape | `access_token, refresh_token?, instance_url, issued_at, expires_in?` | `access_token, refresh_token, expires_in` |
| `refresh_token` rotation | sometimes | **always** — must persist new one |
| `expires_in` typical | omitted on refresh (fallback 7200s) | always 1800s (30 min) |
| Error on dead refresh | 400 `{error: 'invalid_grant', error_description}` | 400 (shape not fully documented; treat same as SFDC OAuth2 convention) |
| "Where's the instance?" | In refresh response (`instance_url`) | In stored `providerMetadata.hubDomain` (from initial authorize response) |
| Provider metadata keys (stored on integration row) | `{ instanceUrl, id, issuedAt, scope }` | `{ hubDomain, hubId, tokenType?, scopes }` |

### What's truly generic

The **workflow** is identical:
1. Load decrypted integration row
2. If `forceRefresh` OR expiry < now + 5min OR no access token → refresh
3. POST form-urlencoded to token endpoint
4. On non-2xx with `invalid_grant` → `IntegrationBrokenError`
5. Parse response, persist new tokens + expiry via `RefreshIntegrationUseCase`
6. Return `CrmCredentials` to the adapter

What varies is tiny:
- The endpoint URL
- The presence of `redirect_uri` in the refresh body
- How to derive `CrmCredentials` for the adapter (which field names come from response vs stored metadata)
- The provider slug to check

### Layering decision

Use the **template method** pattern: one concrete `resolve()` in the base class that orchestrates the flow, with small abstract hooks for the vendor-specific bits. This keeps the shape honest — a new provider (Gmail, HubSpot, Pipedrive) needs ~50 LOC of overrides, not a re-implementation.

---

## Design

### `OAuth2RefreshStrategy` — abstract base class

**Location (phase 1):** `src/modules/crm/auth/oauth2-refresh.strategy.ts`
**Location (phase 2, after hoist):** `src/subsystems/auth/runtime/oauth2-refresh.strategy.ts`

```ts
export interface OAuth2RefreshParams {
  grantType: 'refresh_token';
  clientId: string;
  clientSecret: string;
  refreshToken: string;
  redirectUri?: string;
  /** Escape hatch for provider-specific extras (scopes, audience, etc.) */
  extra?: Record<string, string>;
}

export interface ParsedRefreshResponse {
  accessToken: string;
  /** Omitted if the provider didn't return a new one (SFDC conditional) */
  refreshToken?: string;
  /** Seconds from now. Providers that omit this get a per-subclass default. */
  expiresInSec?: number;
  /**
   * Provider-specific metadata worth persisting back onto the integration
   * row (e.g., SFDC's rotated instance_url). Merged into providerMetadata.
   */
  providerMetadataUpdates?: Record<string, unknown>;
}

export abstract class OAuth2RefreshStrategy implements IAuthStrategy {
  protected abstract readonly provider: string;
  protected abstract readonly defaultExpiresInSec: number;

  constructor(
    protected readonly integrationService: IntegrationService,
    protected readonly refreshUseCase: RefreshIntegrationUseCase,
    protected readonly fetchImpl: FetchLike = fetch,
    protected readonly now: () => number = Date.now,
  ) {}

  // ── Concrete — the entire workflow ─────────────────────────────
  async resolve(
    integrationId: string,
    opts: AuthResolveOptions = {},
  ): Promise<CrmCredentials> {
    const integration = await this.integrationService.findByIdDecrypted(integrationId);
    if (!integration) throw new Error(`Integration ${integrationId} not found`);
    if (integration.provider !== this.provider) {
      throw new Error(
        `${this.constructor.name} called for non-${this.provider} integration ${integrationId} (provider=${integration.provider})`,
      );
    }

    const needsRefresh =
      opts.forceRefresh ||
      this.isExpiring(integration.expiresAt) ||
      !integration.accessToken;

    if (!needsRefresh) {
      return this.buildCredentials(integration.accessToken, integration);
    }

    if (!integration.refreshToken) {
      throw new IntegrationBrokenError(
        integrationId,
        'no_refresh_token',
        'Integration has no refresh token; user must reconnect',
      );
    }

    const refreshed = await this.executeRefresh(integrationId, integration.refreshToken);
    const newExpiresAt = new Date(
      this.now() + (refreshed.expiresInSec ?? this.defaultExpiresInSec) * 1000,
    );
    await this.refreshUseCase.execute({
      integrationId,
      accessToken: refreshed.accessToken,
      refreshToken: refreshed.refreshToken ?? undefined,
      expiresAt: newExpiresAt,
      // Let subclasses persist vendor-specific metadata updates (e.g. SFDC's instance_url).
      providerMetadataUpdates: refreshed.providerMetadataUpdates,
    });

    // Re-read so buildCredentials sees the persisted state (covers metadata updates).
    const updated = { ...integration, accessToken: refreshed.accessToken };
    return this.buildCredentials(refreshed.accessToken, updated);
  }

  // ── Abstract — 4 small hooks for subclasses ────────────────────

  /** Where to POST the refresh grant. */
  protected abstract tokenEndpoint(): string;

  /** Vendor-specific body params beyond grant_type/client_id/client_secret/refresh_token. */
  protected abstract refreshBodyExtras(): Record<string, string>;

  /** Parse raw token response into the shared shape. */
  protected abstract parseRefreshResponse(raw: unknown): ParsedRefreshResponse;

  /** Build CrmCredentials from the (possibly refreshed) access token + stored integration. */
  protected abstract buildCredentials(
    accessToken: string,
    integration: DecryptedIntegration,
  ): CrmCredentials;

  // ── Shared helpers ─────────────────────────────────────────────

  private async executeRefresh(
    integrationId: string,
    refreshToken: string,
  ): Promise<ParsedRefreshResponse> {
    const body = new URLSearchParams({
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
      ...this.refreshBodyExtras(),
    });
    const response = await this.fetchImpl(this.tokenEndpoint(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    });
    if (!response.ok) {
      const err = (await safeJson(response)) as Partial<{ error: string; error_description: string; message: string }>;
      const code = err.error ?? String(response.status);
      // Broken-token classification — the OAuth2 standard error for dead tokens.
      if (response.status === 400 && (err.error === 'invalid_grant' || err.error === 'invalid_token')) {
        throw new IntegrationBrokenError(
          integrationId,
          err.error ?? 'invalid_grant',
          err.error_description ?? err.message ?? 'refresh token rejected',
        );
      }
      throw new Error(
        `${this.provider} token refresh failed: ${response.status} ${code} ${err.error_description ?? err.message ?? ''}`.trim(),
      );
    }
    return this.parseRefreshResponse(await response.json());
  }

  private isExpiring(expiresAt: Date | null): boolean {
    if (!expiresAt) return true;
    return expiresAt.getTime() - this.now() < REFRESH_SAFETY_MS;
  }
}

const REFRESH_SAFETY_MS = 5 * 60 * 1000;

async function safeJson(response: Response): Promise<unknown> {
  try { return await response.clone().json(); } catch { return {}; }
}
```

### `SalesforceAuthStrategy` — subclass (refactor, zero behavior change)

Keeps all existing public behavior. Overrides become trivial:

```ts
export class SalesforceAuthStrategy extends OAuth2RefreshStrategy {
  protected readonly provider = 'salesforce-crm';
  protected readonly defaultExpiresInSec = 7200;

  constructor(
    integrationService: IntegrationService,
    refreshUseCase: RefreshIntegrationUseCase,
    private readonly config: SalesforceOAuthConfig,
    fetchImpl?: FetchLike,
    now?: () => number,
  ) {
    super(integrationService, refreshUseCase, fetchImpl, now);
  }

  protected tokenEndpoint(): string {
    return `https://${this.config.authDomain}/services/oauth2/token`;
  }

  protected refreshBodyExtras(): Record<string, string> {
    return {
      client_id: this.config.clientId,
      client_secret: this.config.clientSecret,
    };
  }

  protected parseRefreshResponse(raw: unknown): ParsedRefreshResponse {
    const r = raw as {
      access_token: string;
      refresh_token?: string;
      instance_url?: string;
      expires_in?: number;
    };
    return {
      accessToken: r.access_token,
      refreshToken: r.refresh_token,
      expiresInSec: r.expires_in,
      // SFDC sometimes returns a new instance_url on refresh — persist it.
      providerMetadataUpdates: r.instance_url ? { instanceUrl: r.instance_url } : undefined,
    };
  }

  protected buildCredentials(accessToken: string, integration: DecryptedIntegration): CrmCredentials {
    const metadata = (integration.providerMetadata ?? {}) as { instanceUrl?: string };
    if (!metadata.instanceUrl) {
      throw new Error(
        `Integration ${integration.id} missing providerMetadata.instanceUrl`,
      );
    }
    return {
      accessToken,
      instanceUrl: metadata.instanceUrl,
      apiVersion: this.config.apiVersion,
    };
  }
}
```

### `HubSpotAuthStrategy` — NEW subclass

```ts
export class HubSpotAuthStrategy extends OAuth2RefreshStrategy {
  protected readonly provider = 'hubspot-crm';
  // HubSpot explicitly documents 30-min access-token lifetime — always returned.
  protected readonly defaultExpiresInSec = 1800;

  constructor(
    integrationService: IntegrationService,
    refreshUseCase: RefreshIntegrationUseCase,
    private readonly config: HubSpotOAuthConfig,
    fetchImpl?: FetchLike,
    now?: () => number,
  ) {
    super(integrationService, refreshUseCase, fetchImpl, now);
  }

  protected tokenEndpoint(): string {
    return 'https://api.hubapi.com/oauth/v1/token';
  }

  protected refreshBodyExtras(): Record<string, string> {
    return {
      client_id: this.config.clientId,
      client_secret: this.config.clientSecret,
      // HubSpot requires redirect_uri on refresh. SFDC doesn't. This is the
      // exact kind of provider divergence Gate-1 extraction needs to catch.
      redirect_uri: this.config.redirectUri,
    };
  }

  protected parseRefreshResponse(raw: unknown): ParsedRefreshResponse {
    const r = raw as {
      access_token: string;
      refresh_token: string; // always present for HubSpot
      expires_in: number;    // always present
    };
    return {
      accessToken: r.access_token,
      refreshToken: r.refresh_token,
      expiresInSec: r.expires_in,
    };
  }

  protected buildCredentials(accessToken: string): CrmCredentials {
    return {
      accessToken,
      // HubSpot doesn't use an instance URL — all calls go to api.hubapi.com.
      // Adapter builds the base URL itself.
    };
  }
}
```

### HubSpot OAuth controller + use case

Mirrors `SalesforceOAuthController` / `SalesforceOAuthUseCase`. Differences:

- **Authorize URL:** `https://app.hubspot.com/oauth/authorize?client_id=...&redirect_uri=...&scope=...&state=...`
- **Token endpoint:** same as refresh
- **Code exchange body:**
  ```
  grant_type=authorization_code
  client_id=...
  client_secret=...
  redirect_uri=...
  code=...
  ```
- **Portal ID discovery:** After exchange, GET `https://api.hubapi.com/oauth/v1/access-tokens/{access_token}` returns `{ hub_id, hub_domain, user, user_id, scopes, app_id, expires_in }`. Use `hub_id` as `externalAccountId`, store `hubDomain` in `providerMetadata`.
- **Scope:** URL-encoded space-separated list (same as SFDC); use the same set HubSpot granted in the authorize URL the user already approved against

Both files land under `src/modules/crm/auth/oauth/` — `hubspot-oauth.use-case.ts` and `hubspot-oauth.controller.ts`. Reuses the same `IOAuthStateStore` (`InMemoryOAuthStateStore`, same 10-min TTL).

### `HubSpotOAuthConfig`

```ts
export interface HubSpotOAuthConfig {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  /** Comma-separated scope list; used for authorize URL. */
  scopes: string[];
}

export const HUBSPOT_OAUTH_CONFIG = Symbol.for('HUBSPOT_OAUTH_CONFIG');
```

Reads from env at module boot: `HUBSPOT_CLIENT_ID`, `HUBSPOT_CLIENT_SECRET`, `HUBSPOT_REDIRECT_URI` (already in `.env`). Scopes hard-coded in the config provider to match what the app registered.

### `HubSpotRestClient` — minimal

```ts
export class HubSpotRestClient {
  constructor(
    private readonly credentials: CrmCredentials,
    private readonly fetchImpl: FetchLike = fetch,
  ) {}

  async listDeals(limit = 10, after?: string): Promise<HubSpotPage<HubSpotDeal>> { ... }
  async listCompanies(limit = 10, after?: string): Promise<HubSpotPage<HubSpotCompany>> { ... }
  async listContacts(limit = 10, after?: string): Promise<HubSpotPage<HubSpotContact>> { ... }
  async getTokenInfo(): Promise<HubSpotTokenInfo> { ... } // GET /oauth/v1/access-tokens/{token}
}
```

Uses raw `fetch` against `https://api.hubapi.com/crm/v3/objects/{deals,companies,contacts}?limit=...&after=...` with `Authorization: Bearer {accessToken}`. Not using `@hubspot/api-client` for the smoke-level work — keep deps narrow, mirror SFDC's thin REST client shape. (Decision revisited if/when the full adapter lands.)

**Note:** this obviates the `bun add @hubspot/api-client` task. Dropping it.

### Module wiring — dual-provider dispatch

`CrmModule` already exports `CRM_AUTH_STRATEGY` as a single binding. Two changes:

1. **Provider registry token:** New `CRM_AUTH_STRATEGY_REGISTRY` binding that returns `Map<string, IAuthStrategy>` keyed by provider slug. Both `CRM_AUTH_STRATEGY` (single) and the registry coexist — existing sync code keeps using the single binding (points at the default); new dispatch-aware code uses the registry.
2. **Env-gated factory:** If `HUBSPOT_CLIENT_ID+SECRET` present → register `HubSpotAuthStrategy` under key `'hubspot-crm'`; if SFDC creds present → SFDC; if neither → stub under `'salesforce-crm'`. Registry exposes `.get(providerSlug)`.

For now, default `CRM_AUTH_STRATEGY` stays wired to SFDC (or stub) — consistent with the existing smoke path. Dispatch by `integrations.provider` happens inside the Phase 1 sync engine later (separate task, tracked under "retire STUB_PROVIDER hardcode" follow-up).

### Smoke scripts

**`scripts/hubspot-smoke.ts`** (NEW)
1. Boot AppModule
2. Resolve HubSpot `IAuthStrategy` via registry
3. Call `.resolve(integrationId)` — should return fresh access token
4. Deliberately set `expiresAt = now - 1s` via direct DB update, call `.resolve(integrationId)` again → should hit the refresh path and return new token
5. Use returned credentials to list 5 Deals via `HubSpotRestClient`
6. Print result

**`scripts/hubspot.ts`** (NEW, analog of `scripts/sfdc.ts`)
Subcommands: `list-deals | list-companies | list-contacts | token-info | describe-property`. Same auth resolution path as `sfdc.ts`, just dispatched to HubSpot.

**`.claude/skills/hubspot/SKILL.md`** — registers the script for Claude, same shape as the sfdc skill.

### Subsystem hoist (`src/subsystems/auth/`)

**Moves (git mv):**

```
src/modules/crm/auth/with-auth-retry.ts              → src/subsystems/auth/runtime/with-auth-retry.ts
src/modules/crm/auth/oauth2-refresh.strategy.ts      → src/subsystems/auth/runtime/oauth2-refresh.strategy.ts
src/modules/crm/auth/oauth/oauth-state.store.ts      → src/subsystems/auth/backends/oauth-state-store/in-memory.ts
                                                      → + src/subsystems/auth/protocols/oauth-state-store.ts (extract interface)
src/shared/crypto/encryption-key.port.ts             → src/subsystems/auth/protocols/encryption-key.ts
src/shared/crypto/env-encryption-key.ts              → src/subsystems/auth/backends/encryption-key/env.ts
```

**Stays in `src/modules/crm/auth/`:**

```
salesforce-auth.strategy.ts   — provider-specific
salesforce-oauth-config.ts
hubspot-auth.strategy.ts
hubspot-oauth-config.ts
stub-auth.strategy.ts
oauth/salesforce-oauth.{controller,use-case}.ts
oauth/hubspot-oauth.{controller,use-case}.ts
```

**New files:**

```
src/subsystems/auth/
  protocols/
    auth-strategy.ts          ← interface IAuthStrategy (moved from ports/crm.port.ts)
    encryption-key.ts
    oauth-state-store.ts
  runtime/
    oauth2-refresh.strategy.ts
    with-auth-retry.ts
    integration-broken.error.ts  ← extracted from salesforce-auth.strategy.ts
  backends/
    encryption-key/env.ts
    oauth-state-store/in-memory.ts
  index.ts                    ← barrel
```

**Import updates:** every file that imports `@modules/crm/auth/with-auth-retry` or similar gets rewritten to `@subsystems/auth/runtime/with-auth-retry` (add path alias to `tsconfig.json`). `IntegrationBrokenError` becomes `@subsystems/auth/runtime/integration-broken.error`.

**`IAuthStrategy` location:** currently in `src/modules/crm/ports/crm.port.ts`. Moves to `src/subsystems/auth/protocols/auth-strategy.ts`. The CRM port file re-exports it for backwards compatibility so `ICrmPort.authStrategy` reference stays clean.

**Why this is safe:** every moved file is generic (no CRM-specific code). All imports get updated atomically. Tests stay green throughout.

### Quality gates (blocker, must pass)

- `bun run typecheck` — clean
- `bun test` — all existing tests pass; new HubSpot strategy tests pass (8-10 cases mirroring SFDC's structure)
- Biome on changed files (skip pre-existing baseline noise)
- Boot backend with HubSpot env vars present → `curl http://localhost:9000/crm/oauth/hubspot/start?userId=11111111-1111-1111-1111-111111111111` returns 302 to `https://app.hubspot.com/oauth/authorize?...` with the right client_id + scopes + state

### Testing strategy

**Unit tests (new):**
- `hubspot-auth.strategy.test.ts` (~10 cases — mirror `salesforce-auth.strategy.test.ts` structure):
  - resolve returns cached token when expiry > safety window
  - resolve refreshes when expiry < safety
  - resolve force-refreshes when opts.forceRefresh
  - resolve throws IntegrationBrokenError when no refresh_token present
  - resolve throws IntegrationBrokenError on 400 invalid_grant from HubSpot
  - resolve persists new refresh_token (rotation)
  - resolve includes redirect_uri in refresh body
  - resolve hits api.hubapi.com/oauth/v1/token
  - mock fetch verifies body is form-urlencoded with expected fields
  - buildCredentials returns accessToken only (no instanceUrl)
- `oauth2-refresh.strategy.test.ts` (~4 cases — invariants across both subclasses):
  - expiry safety window fires refresh 5 min before expiresAt
  - 400 invalid_grant always maps to IntegrationBrokenError
  - no refreshToken → IntegrationBrokenError(no_refresh_token)
  - subclass provider slug mismatch → throw
- `hubspot-oauth.use-case.test.ts` (~6 cases): initiate generates state + correct URL, callback consumes state single-use, callback exchanges code for token, callback reads hub_id via token-info endpoint, callback persists via ConnectIntegrationUseCase

**Existing SFDC tests:** must stay green with zero modification. This is the non-regression signal — if SFDC's tests break, the extraction abstracted too far.

**Manual smoke (when user wakes up):**
1. Boot backend with HubSpot creds in `.env`
2. `curl http://localhost:9000/crm/oauth/hubspot/start?userId=11111111-1111-1111-1111-111111111111` → opens Arc → user clicks Install → HubSpot redirects to callback → integration row lands in DB
3. `bun scripts/hubspot-smoke.ts` → prints 5 Deals from the seeded portal (portal 343182496, which is currently empty — so "0 deals, no error" is success for Gate-1 purposes; seeding is a separate follow-up)

---

## Gate-1 findings doc

**Path:** `docs/gate-1-auth-extraction-findings.md`

Writes up what the HubSpot second-consumer pass revealed:
- **Shape changes forced:** `refreshBodyExtras()` hook added (SFDC didn't need `redirect_uri`; HubSpot does). `providerMetadataUpdates` added to `ParsedRefreshResponse` because SFDC returns new `instance_url` on refresh, HubSpot doesn't.
- **Refresh token rotation:** handled generically in `resolve()` — subclasses parse, base class persists if non-null. No special HubSpot logic needed.
- **Error taxonomy:** `invalid_grant` is the OAuth2 standard. HubSpot + SFDC both use it. Base class catches both + maps to `IntegrationBrokenError`. `invalid_token` added as a second trigger (seen in some HubSpot error shapes).
- **What stayed invariant:** 5-min safety window, `forceRefresh` escape hatch, POST with form-urlencoded body, `invalid_grant` → `IntegrationBrokenError`, `no_refresh_token` → `IntegrationBrokenError`, clock + fetch injection for tests.
- **Recommendations for upstream `subsystems/auth/`:** the template-method shape ports cleanly. The RFC-sketched `OAuth2RefreshStrategy` base class should land with the four hooks identified here (`tokenEndpoint`, `refreshBodyExtras`, `parseRefreshResponse`, `buildCredentials`). A fifth hook — `providerMetadataUpdates` — belongs on `ParsedRefreshResponse`, not as a method, since not every provider returns updatable metadata.

This doc drops straight into the upstream PR narrative when issue #59 is actioned.

---

## Execution order

1. ✅ Research (done)
2. **Install prerequisites:** skipped — using raw fetch, no `@hubspot/api-client` dependency
3. **Extract `OAuth2RefreshStrategy`** base class + `IntegrationBrokenError` (co-located in `src/modules/crm/auth/` pre-hoist)
4. **Refactor SFDC strategy** to inherit — all SFDC tests green as regression signal
5. **Write HubSpotAuthStrategy** + unit tests
6. **Write HubSpot OAuth use case + controller** — mirrors SFDC one-to-one
7. **Write HubSpotRestClient** (minimal — listDeals/listCompanies/listContacts/getTokenInfo)
8. **Wire CrmModule** — env-gated dual-provider registry
9. **Smoke scripts** — `scripts/hubspot-smoke.ts` + `scripts/hubspot.ts` + skill
10. **Hoist** to `src/subsystems/auth/` — mechanical moves + import updates
11. **Quality gates** — typecheck, tests, boot check
12. **Write findings doc**
13. **Commits + push + briefing**

## Commits planned

1. `feat(auth): extract OAuth2RefreshStrategy base class from SalesforceAuthStrategy`
2. `feat(auth): add HubSpotAuthStrategy + OAuth controller + minimal REST client`
3. `feat(crm): env-gated dual-provider auth dispatch`
4. `refactor(auth): hoist generic auth primitives to src/subsystems/auth/`
5. `feat(tooling): hubspot CLI + smoke script + skill`
6. `docs: Gate-1 auth extraction findings for codegen-patterns #59`

## Risks + mitigations

| Risk | Mitigation |
|------|------------|
| SFDC test regression | Run tests after every step, not just at end. If a test breaks, undo immediately. |
| Base class abstracts too far; new provider needs 6th hook | Only extract what BOTH SFDC and HubSpot need identically. Keep escape hatches (`extra` records) in place. |
| Import path churn from hoist breaks unrelated code | Use `bun run typecheck` between each batch of moves. |
| HubSpot returns unexpected response shape | parseRefreshResponse uses defensive `as` casting — any missing key surfaces as undefined, not a crash. Tests verify happy path; real-first-call will surface surprises. |
| User wakes up and backend isn't running for OAuth callback | Briefing explicitly states "boot backend first, THEN click Install." |
| HubSpot's authorize URL the user already pasted has wrong redirect (port 3000) | User already updated HubSpot app settings to port 9000 — confirmed in the message. |

## Morning-ready briefing checklist

At end of session, deliver a summary with:
1. What's committed + pushed
2. What the user does first:
   - `pts services up` (if not running)
   - `bun src/main.ts` in a terminal
   - In another terminal: `curl -v http://localhost:9000/crm/oauth/hubspot/start?userId=11111111-1111-1111-1111-111111111111` → copy the 302 URL → paste into Arc
   - Approve in HubSpot → browser redirects to callback → backend captures, persists, 302s to success
   - `bun scripts/hubspot-smoke.ts` → should print token info + 0 Deals (empty portal)
3. Next step pointer: Meridian seed for HubSpot + actual CRM adapter (CRM Stack 3) — separate spec.
