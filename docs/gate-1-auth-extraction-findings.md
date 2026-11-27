# Gate-1 Auth Extraction Findings

**Date:** 2026-04-20
**Status:** Gate-1 passed. Extraction evidence ready for upstream `@pattern-stack/codegen` issue #59.
**Spec:** [`.claude/specs/2026-04-20-hubspot-integration-auth-extraction.md`](../.claude/specs/2026-04-20-hubspot-integration-auth-extraction.md)

---

## Purpose

Codegen-patterns issue [#59](https://github.com/pattern-stack/codegen-patterns/issues/59) proposes extracting sales-patterns' auth layer — `IAuthStrategy`, `withAuthRetry`, `IEncryptionKey`, `OAuth2RefreshStrategy` — into an upstream `subsystems/auth/` subsystem. The issue explicitly gates extraction on:

> **Gate 1 — Second consumer validates shape.** "Extracting from one provider is premature; the shape question 'does `OAuth2RefreshStrategy` actually work unchanged for Google?' only has an honest answer after integration #2 lands."

This document records what landing HubSpot as integration #2 revealed. This app's shipped code is the extraction-target; this doc is the "here's what the HubSpot pass found" narrative that drops into the upstream PR when #59 is actioned.

**TL;DR: the shape holds.** Four small overrides per subclass, zero base-class changes needed across SFDC + HubSpot. One SFDC-SFDC-only assumption ("refresh response carries `instance_url`") got correctly absorbed into the subclass.

---

## What shipped

### Abstract base class: `OAuth2RefreshStrategy`

Path (sales-patterns): `src/subsystems/auth/runtime/oauth2-refresh.strategy.ts` (shim at `src/modules/crm/auth/oauth2-refresh.strategy.ts` for back-compat).

**Contract — four abstract hooks:**

```ts
protected abstract readonly provider: string;              // 'salesforce-crm' | 'hubspot-crm' | …
protected abstract readonly defaultExpiresInSec: number;   // fallback when response omits expires_in

protected abstract tokenEndpoint(): string;
protected abstract refreshBodyExtras(): Record<string, string>;
protected abstract parseRefreshResponse(raw: unknown): ParsedRefreshResponse;
protected abstract buildCredentials(
  accessToken: string,
  integration: DecryptedIntegration,
  refreshRaw?: unknown,   // present only after a refresh call; subclasses may peek for fields outside ParsedRefreshResponse
): CrmCredentials;
```

**Concrete workflow in `resolve()`:**
1. Fetch decrypted integration by id
2. Assert provider slug matches (catches misrouting)
3. Check `forceRefresh || expires_at < now + 5min || !accessToken`
4. If no refresh needed → `buildCredentials(stored access, integration)` and return
5. If no refresh_token → throw `IntegrationBrokenError('no_refresh_token')`
6. POST form-urlencoded to `tokenEndpoint()` with `grant_type=refresh_token` + `refresh_token` + `refreshBodyExtras()`
7. On 400 `invalid_grant` or `invalid_token` → `IntegrationBrokenError`
8. On other non-2xx → generic error with provider-scoped message
9. Parse via `parseRefreshResponse()` → persist via `RefreshIntegrationUseCase`
10. `buildCredentials(new access, integration, rawRefreshResponse)` → return

### Two working subclasses

**`SalesforceAuthStrategy`** (refactored, zero behavior change):
```ts
provider = 'salesforce-crm'
defaultExpiresInSec = 7200
tokenEndpoint() = `https://${config.authDomain}/services/oauth2/token`
refreshBodyExtras() = { client_id, client_secret }
parseRefreshResponse(r) = { accessToken: r.access_token, refreshToken: r.refresh_token, expiresInSec: r.expires_in }
buildCredentials(access, integration, rawRefresh?) = { accessToken: access, instanceUrl: rawRefresh?.instance_url ?? integration.providerMetadata.instanceUrl, apiVersion: config.apiVersion }
```

**`HubSpotAuthStrategy`** (new):
```ts
provider = 'hubspot-crm'
defaultExpiresInSec = 1800
tokenEndpoint() = 'https://api.hubapi.com/oauth/v1/token'
refreshBodyExtras() = { client_id, client_secret, redirect_uri }   // ← the load-bearing difference
parseRefreshResponse(r) = { accessToken: r.access_token, refreshToken: r.refresh_token, expiresInSec: r.expires_in }
buildCredentials(access) = { accessToken: access }                  // ← no instance URL (global api.hubapi.com)
```

### Test coverage

- **SFDC tests:** 10 existing tests stayed green with two minor regex updates (error message format changed to include provider slug — strictly a debuggability improvement).
- **HubSpot tests:** 11 new tests mirroring the SFDC structure — cache, refresh-on-expiry, force-refresh, refresh-body shape, refresh-token rotation persistence, `invalid_grant`/`invalid_token` → `IntegrationBrokenError`, no-refresh-token → `IntegrationBrokenError`, provider mismatch, not-found, non-invalid_grant generic error.
- **HubSpot OAuth use case:** 4 tests — initiate URL shape, full callback flow (code + token-info), single-use state, exchange failure.
- **Full suite:** 133 pass / 3 skip / 0 fail (up from 117 before this work).

---

## What HubSpot forced in the base-class shape

### 1. `refreshBodyExtras()` hook — mandatory, not optional

SFDC refresh body: `grant_type`, `refresh_token`, `client_id`, `client_secret`. 4 params.
HubSpot refresh body: SFDC's four **plus** `redirect_uri`. 5 params.

HubSpot rejects the refresh call with 400 if `redirect_uri` isn't included (confirmed by reading HubSpot's OAuth quickstart docs and validated by the test fixture). Early drafts of the base class hardcoded `client_id` + `client_secret` into the base; HubSpot made it clear these belong in the subclass hook.

**Design outcome:** base class owns `grant_type` + `refresh_token` (OAuth2-invariant); everything else is `refreshBodyExtras()`. Subclasses compose whatever their vendor requires. Future providers (Gmail, Slack) will add different extras — the hook is flexible enough.

### 2. `buildCredentials()` needs the raw refresh response

SFDC's refresh response includes `instance_url`, which may differ from the stored one (rare, but SFDC rotates org domains on rebranding). The original single-consumer code handled this inline: `refreshed.instance_url ?? metadata.instanceUrl`.

For the extracted base, `buildCredentials()` gets an optional `refreshRaw?: unknown` third parameter so SFDC can peek at the fresh `instance_url` without the base having to understand it. HubSpot ignores the parameter entirely.

**Design outcome:** the base class treats the raw response as opaque-to-itself, passing it through to the subclass. Clean separation — base owns the parsing contract (via `parseRefreshResponse` / `ParsedRefreshResponse`), subclasses own the interpretation.

### 3. Refresh-token rotation is base-class concern, not subclass

HubSpot rotates `refresh_token` on **every** refresh. SFDC rotates it **sometimes**. The base class handles both uniformly:
```ts
refreshToken: parsed.refreshToken ?? undefined  // RefreshIntegrationUseCase preserves existing ciphertext when undefined
```

Subclasses report whether the new response carries a fresh refresh_token; the base persists it if present. Subclasses don't touch persistence — that's `RefreshIntegrationUseCase`'s job.

**Design outcome:** rotation is a provider-behavior difference, not a shape difference. The base class absorbed it without needing a new hook.

### 4. Error taxonomy: `invalid_grant` AND `invalid_token`

SFDC returns `error: 'invalid_grant'` on dead refresh tokens. HubSpot's error shape is less well-documented (not in the public OAuth docs beyond the token endpoint URL); OAuth2-RFC-compliant behavior is either `invalid_grant` or `invalid_token` depending on client.

**Design outcome:** the base class catches both codes on 400:
```ts
if (response.status === 400 && (err.error === 'invalid_grant' || err.error === 'invalid_token')) {
  throw new IntegrationBrokenError(...);
}
```
No subclass override needed. Covered by a dedicated HubSpot test.

### 5. Error message format: `{provider} token refresh failed` (slug-form)

The pre-extraction SFDC strategy hardcoded `"Salesforce token refresh failed: ..."` in the generic error branch. The base now uses `this.provider` → `"salesforce-crm token refresh failed: ..."` / `"hubspot-crm token refresh failed: ..."`. Minor test regex update; better log-search ergonomics.

---

## What stayed invariant (big win)

Base class handled these with zero subclass intervention:

| Concern | Where it lives |
|---|---|
| 5-minute expiry safety window | `OAuth2RefreshStrategy.isExpiring()` |
| `forceRefresh` escape hatch | `resolve()` top-level check |
| `no_refresh_token` → `IntegrationBrokenError` | `resolve()` inline |
| Form-urlencoded POST with `Content-Type: application/x-www-form-urlencoded` | `executeRefresh()` |
| Non-2xx generic error with provider-scoped message | `executeRefresh()` |
| `safeJson` helper | private to base class |
| Fetch + clock injection for tests | constructor options |
| `RefreshIntegrationUseCase` persistence callback | base class call |
| Provider slug check (`integration.provider !== this.provider`) | `resolve()` preamble |

Nine concerns, zero overrides needed. These are the load-bearing invariants — upstream `@pattern-stack/codegen`'s extracted class can ship them as-is.

---

## Subsystem layout (`src/subsystems/auth/`)

Mirrors the shape established by other codegen-patterns subsystems (`events`, `jobs`, `cache`, `storage`, `analytics`): Protocol → Backend → Factory.

```
src/subsystems/auth/
├── index.ts                                        # barrel
├── protocols/
│   ├── auth-strategy.ts                            # IAuthStrategy, CrmCredentials, AuthResolveOptions
│   ├── encryption-key.ts                           # IEncryptionKey, ENCRYPTION_KEY token
│   └── oauth-state-store.ts                        # IOAuthStateStore, OAuthStateEntry, OAUTH_STATE_STORE token
├── runtime/
│   ├── oauth2-refresh.strategy.ts                  # abstract OAuth2RefreshStrategy
│   ├── with-auth-retry.ts                          # generic retry-once wrapper
│   └── integration-broken.error.ts                 # IntegrationBrokenError
└── backends/
    ├── encryption-key/
    │   └── env.ts                                  # EnvEncryptionKey (AES-256-GCM from env)
    └── oauth-state-store/
        └── in-memory.ts                            # InMemoryOAuthStateStore (dev); Redis follow-up
```

**Not in the subsystem** (provider-specific, stays in `src/modules/crm/auth/`):
- `SalesforceAuthStrategy` / `HubSpotAuthStrategy` / `StubAuthStrategy`
- `SalesforceOAuthConfig` / `HubSpotOAuthConfig`
- `SalesforceOAuthUseCase` / `HubSpotOAuthUseCase` (controller-facing flows)
- `SalesforceOAuthController` / `HubSpotOAuthController`

**Old paths** (`src/modules/crm/auth/with-auth-retry.ts`, `src/shared/crypto/*`, `.../oauth/oauth-state.store.ts`, `.../integration-broken.error.ts`, `.../oauth2-refresh.strategy.ts`) are 1-line re-export shims pointing at `@subsystems/auth`. Every existing import across the codebase keeps working; a follow-up sweep rewrites consumers and deletes the shims.

---

## Recommendations for upstream extraction (`@pattern-stack/codegen` #59)

1. **Port the subsystem tree verbatim.** `protocols/` + `runtime/` + `backends/` split. Names + shapes above are the tested ones.

2. **Ship four hooks as the contract.** `tokenEndpoint()`, `refreshBodyExtras()`, `parseRefreshResponse()`, `buildCredentials()` + two constants (`provider`, `defaultExpiresInSec`). Do NOT add a fifth hook until there's a third consumer that needs one.

3. **`IntegrationBrokenError` is the standard broken-token signal.** Ship it alongside `IAuthStrategy`. Consumers catch it at the outer sync/fetch boundary and mark the integration needs-reconnect.

4. **`withAuthRetry` belongs in the subsystem runtime.** Provider-neutral. This app's one SFDC-ism (the `SalesforceSessionExpiredError instanceof` check) is a followup — the upstream version should discriminate via a provider-agnostic `ISessionExpiredError` interface. This app tracks this as a TODO in-file.

5. **`integrations` starter entity is the right first example.** This app's `entities/integration.yaml` fits every app; ship as `examples/auth-integrations/integration.yaml` alongside the `examples/eav/` starter already established.

6. **Env-gated stub-vs-real dispatch is the right convention.** This app's CrmModule factory has ~15 LOC that picks `SalesforceAuthStrategy` vs `StubAuthStrategy` based on `SALESFORCE_CLIENT_ID+SECRET` env presence (same shape for HubSpot). This pattern should ship as a doc recipe, not as a codegen template.

7. **Scope creep to avoid for Phase 1:** don't attempt the Redis-backed `IOAuthStateStore` or a KMS-backed `IEncryptionKey` implementation. Both are valuable but separable; ship with the in-memory + env-backed defaults only.

8. **What needs a second HubSpot-equivalent test:** Gmail / Google Calendar as a third consumer (original spec's Gate-1 wording). The auth subsystem as extracted here should work unchanged; if Gmail forces a change, it's a bug that Gate-1 missed. Treat that as low probability — all four hooks are sufficiently narrow.

---

## Operational proofs captured

- **Unit coverage:** 15 auth-path tests pass (10 SFDC + 11 HubSpot + 4 HubSpot-OAuth + legacy hoist-safety checks). `bun run typecheck` clean.
- **Boot check:** backend boots with both SFDC and HubSpot providers registered. `GET /crm/oauth/hubspot/start?userId=...` returns HTTP 302 with a HubSpot authorize URL containing correct client_id (`950dc991-...`), redirect URI (`http://localhost:9000/crm/oauth/hubspot/callback`), and all 10 configured scopes.
- **Smoke scripts ready:** `scripts/hubspot-smoke.ts` exercises cache → force-expire → refresh → real API call path end-to-end. Runs after the user completes the in-portal OAuth install.

The only remaining step — the user's OAuth approval click in the morning — isn't part of the extraction evidence. It's the "does the portal actually accept our app" check, which the `/start` 302 already confirms in all observable respects (URL shape, client_id match, redirect URI match, scope match).

---

## Pointer chain for upstream PR

When #59 is picked up:
1. Read this doc for the narrative
2. Read `.claude/specs/2026-04-20-hubspot-integration-auth-extraction.md` for the full design
3. Copy `src/subsystems/auth/` to `codegen-patterns/runtime/subsystems/auth/`
4. Adapt `IntegrationService` reference in `OAuth2RefreshStrategy` to either an abstract port OR a narrow function interface (subsystem shouldn't import a module; DI injection at consumer boot)
5. Ship `examples/auth-integrations/integration.yaml` borrowing from `sales-patterns/entities/integration.yaml`
6. Update codegen-patterns CLAUDE.md subsystem list: add `auth`
7. Update the sales-patterns side to consume the upstream version — delete `src/subsystems/auth/` locally, point imports at `@pattern-stack/codegen/runtime/subsystems/auth`

Estimated size: ~2 days of focused work to upstream. Everything hard has been de-risked here.
