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
  DATABASE_URL=postgresql://postgres:pass@localhost:54322/dealbrain_v2 \
  bun src/main.ts
  ```
- Salesforce access token + instance URL in env (consumed by `StubAuthStrategy`):
  ```
  SALESFORCE_ACCESS_TOKEN=00Dxx...!yyy
  SALESFORCE_INSTANCE_URL=https://your-org.my.salesforce.com
  SALESFORCE_API_VERSION=60.0       # optional, defaults to 60.0
  ```
  Obtain via `sf org login web` → `sf org display --target-org <alias>` (JWT or OAuth).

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

## Known gaps (Stack D — task #22)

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
