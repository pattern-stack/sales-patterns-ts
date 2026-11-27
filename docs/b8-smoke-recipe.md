# CRM Sync v2 — Manual Smoke Recipe

Operator procedure for verifying the v2 CRM sync pipeline against a running
dev instance. Complements the automated B8 test at
`src/modules/crm/use-cases/__tests__/sync-crm-entities.e2e.test.ts`
(env-gated on `CRM_E2E_DATABASE_URL`).

## Prerequisites

- Dev Postgres running (docker-compose) with the v2 schema applied, including
  `pipelines`, `stages`, `record_types`.
- Backend booted with `CRM_SYNC_V2=true` (default):
  ```
  CRM_SYNC_V2=true \
  DATABASE_URL=postgresql://postgres:pass@localhost:54322/sales_patterns \
  bun src/main.ts
  ```
- Env vars (Stack D):
  ```
  TOKEN_ENCRYPTION_KEY=<base64-32-bytes>   # openssl rand -base64 32
  SALESFORCE_CLIENT_ID=<connected-app-consumer-key>
  SALESFORCE_CLIENT_SECRET=<connected-app-consumer-secret>
  SALESFORCE_AUTH_DOMAIN=login.salesforce.com   # or test.salesforce.com for sandbox
  SALESFORCE_REDIRECT_URI=http://localhost:3000/crm/oauth/salesforce/callback
  CRM_OAUTH_SUCCESS_REDIRECT=/integrations
  SALESFORCE_API_VERSION=60.0   # optional
  ```
- Dev fallback: when SFDC OAuth creds are absent, CrmModule falls back to
  `StubAuthStrategy` which reads `SALESFORCE_ACCESS_TOKEN` +
  `SALESFORCE_INSTANCE_URL` directly (same as pre-D6 behavior). Intended
  for local smoke tests against a hand-minted token.

## Step 0 — Boot check

```bash
curl -s http://localhost:3000/pipelines
# → [] (empty array, 200)
curl -s http://localhost:3000/stages
# → [] (empty array, 200)
curl -s http://localhost:3000/record_types
# → [] (empty array, 200)
```

If any returns 404 or 500, CrmModule isn't wired — check `app.module.ts` imports
`CrmModule` and `CRM_SYNC_V2_FLAG` resolves at boot.

## Step 1 — Seed FieldDefinitions for your org

The sync-entities use case only stores EAV rows for keys that have a matching
`field_definitions` row. Run the schema sync first (or POST directly) to
populate:

```bash
# Option A: run schema sync use case (recommended — discovers real SFDC fields)
# No HTTP route exposed yet; run via Nest dev console or add a test endpoint.

# Option B: hand-seed a few definitions
curl -X POST http://localhost:3000/field_definitions \
  -H 'Content-Type: application/json' \
  -d '{
    "userId": "<your-user-uuid>",
    "entityType": "opportunity",
    "provider": "salesforce-crm",
    "key": "Custom_ARR__c",
    "label": "ARR",
    "dataType": "decimal",
    "isRequired": false,
    "isCustom": true
  }'
```

## Step 2 — Trigger sync

There's no HTTP route for `SyncCrmEntitiesUseCase` in the current build (Stack D
will wire a job + webhook). Invoke via a manual Nest-console script or temporary
controller. Example script `scripts/sync-now.ts`:

```ts
// scripts/sync-now.ts
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../src/app.module';
import { SyncCrmEntitiesUseCase } from '../src/modules/crm/use-cases/sync-crm-entities.use-case';

const app = await NestFactory.createApplicationContext(AppModule);
const useCase = app.get(SyncCrmEntitiesUseCase);
const result = await useCase.execute({
  integrationId: 'smoke-integration',   // arbitrary — per-integration dispatch = Stack D
  userId: '<your-user-uuid>',
  provider: 'salesforce-crm',
});
console.log('Sync result:', result);
await app.close();
```

Run: `bun scripts/sync-now.ts`.

## Step 3 — Verify rows landed

```bash
curl -s http://localhost:3000/accounts | jq 'length'
curl -s http://localhost:3000/opportunities | jq 'length'

# Inspect one with fields merged (paired read from ADR-13)
curl -s http://localhost:3000/opportunities/<id>/with-fields | jq .
```

Expected:
- One row per opportunity/account/contact from your SFDC subset.
- `opportunities[].account_id` points at a real `accounts.id` (FK resolution).
- `/with-fields` response carries dynamic custom keys under `fields`.

## Step 4 — Verify loopback suppression

1. PATCH an opportunity via the v2 write path:
   ```bash
   curl -X PATCH http://localhost:3000/opportunities/<id> \
     -H 'Content-Type: application/json' \
     -d '{ "fields": { "Custom_ARR__c": 50000 } }'
   ```
2. Re-run the sync script immediately. The SFDC modstamp bump will return the
   same opportunity; the fingerprint store will match and the row will NOT
   be rewritten. Counts in the sync result should still show `opportunity: 1`
   (record seen) but no row change in the DB.

## OAuth connect flow (Stack D / D5+D6)

Once `SALESFORCE_CLIENT_ID` + `SALESFORCE_CLIENT_SECRET` are in env and
the connected app has `http://localhost:3000/crm/oauth/salesforce/callback`
registered as a redirect URI, the full OAuth flow works end-to-end:

1. Open `http://localhost:3000/crm/oauth/salesforce/start?userId=<your-user-uuid>`
   in a browser. Expect a 302 to `https://login.salesforce.com/services/oauth2/authorize?...`
   with `response_type=code`, the configured `client_id`, a hex state, and
   scopes `api refresh_token offline_access`.
2. Approve in SFDC. Browser returns to `/crm/oauth/salesforce/callback?code=...&state=...`.
3. Backend exchanges the code for access + refresh tokens, fetches the org
   id via `/services/oauth2/userinfo`, persists via ConnectIntegrationUseCase
   (access + refresh encrypted at rest with AES-256-GCM), and 302s to
   `CRM_OAUTH_SUCCESS_REDIRECT` (default `/integrations`).
4. Verify: `curl http://localhost:3000/integrations` — expect one row with
   `provider: "salesforce-crm"`, an `external_account_id`, and ciphertext
   `access_token` + `refresh_token` columns. Never expect plaintext tokens
   in any REST response.

## Running sync with a real integration

Replace Step 2 of the sync recipe with the integration's id:

```ts
// scripts/sync-now.ts
const integration = await db.query.integrations.findFirst({
  where: (i, { eq, and }) => and(eq(i.userId, '<your-user-uuid>'), eq(i.provider, 'salesforce-crm')),
});
const useCase = app.get(SyncCrmEntitiesUseCase);
const result = await useCase.execute({
  integrationId: integration!.id,
  userId: integration!.userId,
  provider: 'salesforce-crm',
});
```

SalesforceAuthStrategy will resolve the access token, refresh it via
`/services/oauth2/token` if it's within the 5-minute expiry window, and
supply the sync use case with fresh `CrmCredentials`. On `invalid_grant`
the strategy throws `IntegrationBrokenError`; expose that in the UI as a
reconnect prompt.

## Known gaps (remaining follow-ups)

- **Auth**: `StubAuthStrategy` reads directly from `process.env`. Real
  `SalesforceAuthStrategy` reads from an `integrations` row, handles OAuth
  refresh, encrypts tokens at rest.
- **Per-integration dispatch**: `STUB_PROVIDER = 'salesforce-crm'` is wired
  globally. Real dispatch looks up the integration's provider type.
- **Cursor persistence**: `StubSyncSubscriptionStore` is in-memory — cursors
  reset on app restart. Real store persists to a `sync_subscriptions` table.
- **Loopback cache**: `StubLoopbackFingerprintStore` is in-memory — cross-
  process races can echo. Real store uses Redis.

## Troubleshooting

- **`no field_definitions for keys [...]`** — run Step 1 first. The sync
  persists rows for entity columns always, and EAV rows only for known
  FieldDefinitions; missing definitions abort the transaction.
- **FK violation on `opportunity.account_id`** — run sync twice. The first
  pass may persist accounts after opportunities try to resolve them if
  cursor state is stale; the second pass picks up the now-persisted parent.
- **Unknown role on opportunity_contact** — SFDC returns free-text role
  strings. The junction port normalizes unknown roles to `influencer`; raw
  string is not preserved today (follow-up).
