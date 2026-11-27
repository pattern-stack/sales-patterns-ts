---
name: sfdc
description: Query, describe, and modify Salesforce records in the connected sales-patterns sandbox via the app's existing auth path (SalesforceAuthStrategy + encrypted integration row). Use when smoke-testing the CRM sync engine, inspecting sandbox data, touching a record to force the next sync to see a change, or debugging field mappings. Trigger words: "SFDC", "Salesforce", "SOQL", "describe the Opportunity object", "touch an opportunity", "what fields does X have in SFDC", "update SFDC record".
allowed-tools: Bash, Read
---

# SFDC CLI

## Purpose

Exposes Salesforce against the **same auth path the app uses**: `SalesforceAuthStrategy` resolves the seeded `integrations` row, decrypts tokens, auto-refreshes on expiry, and hands back fresh credentials to a one-shot `SalesforceRestClient`. Lets Claude independently poke the sandbox during smoke-testing without asking the user to run queries.

## Prerequisites

- Docker postgres running (`pts services up`) — the script reads the `integrations` row.
- A real `integrations` row seeded via `bun scripts/seed-integration.ts` OR via the OAuth flow (`/crm/oauth/salesforce/start`). Provider must be `salesforce-crm`.
- Env vars that the app already needs to boot: `DATABASE_URL`, `TOKEN_ENCRYPTION_KEY`, and if the integration row's token is stale, `SALESFORCE_CLIENT_ID` + `SALESFORCE_CLIENT_SECRET` so refresh succeeds.
- `SYNC_INTEGRATION_ID` env var is optional; defaults to the seeded smoke UUID `300937f6-39cd-4120-8f91-b8ef27e8c483`.

Run via `mise exec --` so the project's pinned bun + node versions resolve.

## Subcommands

Each emits JSON to stdout. Errors go to stderr with exit code 1.

| Command | Example |
|---------|---------|
| `query <SOQL>` | `bun scripts/sfdc.ts query "SELECT Id, Name, StageName FROM Opportunity LIMIT 5"` |
| `describe <Object>` | `bun scripts/sfdc.ts describe Opportunity` — returns a slimmed describe (name/label/type/custom/picklistValues per field) |
| `describe-global` | `bun scripts/sfdc.ts describe-global` — lists all SObjects (name/label/custom/queryable/updateable) |
| `get <Object> <Id>` | `bun scripts/sfdc.ts get Opportunity 006xx0000123 --fields=Name,StageName,Amount` |
| `create <Object> <JSON>` | `bun scripts/sfdc.ts create Opportunity '{"Name":"Test","StageName":"Prospecting","CloseDate":"2026-12-31"}'` |
| `update <Object> <Id> <JSON>` | `bun scripts/sfdc.ts update Opportunity 006xx0000123 '{"Amount": 50000}'` |
| `delete <Object> <Id>` | `bun scripts/sfdc.ts delete Opportunity 006xx0000123` |

## Instructions

1. Always prefix with `mise exec --` so bun and node resolve to the project's pinned versions (`mise exec -- bun scripts/sfdc.ts ...`).
2. For multi-line SOQL, pass the whole string as a single quoted argument.
3. `describe` output is slimmed to the commonly-needed fields — for the full jsforce describe, run a custom SOQL against `EntityDefinition` / `FieldDefinition` or extend the script.
4. When smoke-testing D10/D9 fixes (where the sync differ needs an actual change to fire the sink's write path), use `update` to bump any field on a target record. The next `bun scripts/sync-now.ts` will flow that record through `upsertByExternalId`.
5. **Don't** create records unless the user asked for it — creates pollute the sandbox. Prefer `update` on an existing test record when forcing a sync change.
6. **Don't** delete records without explicit user authorization. Hard deletes are unrecoverable (rely on recycle-bin reconciliation, not yet implemented).

## Output

Raw JSON from Salesforce (slimmed for `describe`). Example:

```json
{
  "count": 3,
  "records": [
    { "attributes": { "type": "Opportunity", "url": "/services/data/v60.0/sobjects/Opportunity/006..." }, "Id": "006...", "Name": "Acme Renewal", "StageName": "Proposal" }
  ]
}
```

## Examples

### Query a few opportunities

```bash
mise exec -- bun scripts/sfdc.ts query "SELECT Id, Name, StageName, Amount FROM Opportunity ORDER BY LastModifiedDate DESC LIMIT 5"
```

### Force a sync change (to exercise D10 canonical_state fix)

```bash
# 1. Find an opportunity
mise exec -- bun scripts/sfdc.ts query "SELECT Id, Name FROM Opportunity LIMIT 1"
# 2. Bump its description (harmless field)
mise exec -- bun scripts/sfdc.ts update Opportunity 006xx0000abc '{"Description": "smoke-test-touch"}'
# 3. Re-run sync — that one record flows through the sink
mise exec -- bun scripts/sync-now.ts
```

### Inspect custom fields before running schema sync

```bash
mise exec -- bun scripts/sfdc.ts describe Opportunity | jq '.fields[] | select(.custom)'
```
