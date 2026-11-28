# ADR-0003 — Sync Run Audit Model

**Date:** 2026-04-19
**Status:** Accepted
**Context spec:** [2026-04-19 Sync Engine Protocols](../../specs/2026-04-19-sync-engine-protocols.md)

---

## Context

Every sync touches records in the local database. Today (v2, pre-spec) every sync silently upserts — old values are overwritten with no record of what changed. The smoke test that motivated this ADR edited two SFDC opportunities (one stage flip, one amount change); the sync picked up the new state, but **nothing in our system recorded that anything changed**. Counts only.

This is insufficient for:

- User-facing change feeds ("what updated in my CRM today?")
- Change-triggered workflows ("stage → Closed Won fires a celebration")
- Auditing ("when did this opportunity first become Closed Won?")
- Debugging loopback suppression ("did our writeback round-trip cleanly?")
- Drift detection ("why do these two fields keep flipping back and forth?")

V1 (the previous app) built audit tables for this: `sync_runs` + `sync_run_items` + `sync_cdc_events`. V1's shape is sound but has one weakness: `sync_run_items.data: jsonb` is freeform — there's no enforced structure for "what changed."

## Decision

We adopt v1's two-table audit model with one structural improvement.

### Three tables

**`sync_runs`** — one row per sync invocation.

| Column | Type | Purpose |
|---|---|---|
| id | uuid | PK |
| integration_id | uuid FK | Which integration |
| subscription_id | uuid FK | Which scoped subscription (cursor owner) |
| provider | text | e.g. `salesforce-crm` |
| direction | enum | `inbound` \| `outbound` |
| action | enum | `poll` \| `cdc` \| `webhook` \| `manual` \| `writeback` |
| entity_type | text | nullable; per-entity runs set this, cross-entity runs leave null |
| status | enum | `running` \| `success` \| `failed` \| `no_changes` |
| records_found | int | upstream said this many changed |
| records_processed | int | we applied this many (noops + loopbacks excluded) |
| cursor_before | jsonb | subscription cursor at run start |
| cursor_after | jsonb | subscription cursor at run end |
| duration_ms | int | nullable until complete |
| error | text | nullable; set when status=failed |
| started_at | timestamptz | non-null |
| completed_at | timestamptz | nullable until complete |

**`sync_run_items`** — one row per change the run touched.

| Column | Type | Purpose |
|---|---|---|
| id | uuid | PK |
| sync_run_id | uuid FK | Parent run |
| entity_type | text | `opportunity` \| `account` \| `contact` \| ... |
| external_id | text | Provider id |
| local_id | uuid | nullable (null on delete-of-unknown) |
| operation | enum | `created` \| `updated` \| `deleted` \| `noop` \| `noop_loopback` |
| status | enum | `success` \| `failed` |
| **changed_fields** | **jsonb** | **Structured — see below** |
| title | text | Human-friendly label (e.g. opportunity name) |
| error | text | nullable |
| created_at | timestamptz | non-null |

**`sync_subscriptions`** — cursor owner, defined per spec (not in this ADR).

### Structured `changed_fields`

The key difference from v1:

```jsonc
{
  "stage_name": { "from": "Prospecting",  "to": "Closed Won" },
  "amount":     { "from": 120000,          "to": 180000       },
  "close_date": { "from": "2026-06-30",    "to": "2026-05-15" }
}
```

Every value is `{ from, to }`. No freeform payloads. This is enforced by convention and by a Zod schema in the runtime — `sync_run_items.changed_fields` always conforms.

Special values:
- `operation: 'created'` → `changed_fields` has `{ from: null, to: <value> }` for each non-null field
- `operation: 'deleted'` → `changed_fields` has `{ from: <value>, to: null }` for each non-null field (provides final-state snapshot)
- `operation: 'noop'` / `'noop_loopback'` → `changed_fields: {}`

### What we gain

- **Queryability.** "When did this opp first become Closed Won?":
  ```sql
  SELECT sr.started_at, sri.changed_fields->'stage_name'
    FROM sync_run_items sri
    JOIN sync_runs sr ON sr.id = sri.sync_run_id
   WHERE sri.external_id = '006gL00000IsWAJQA3'
     AND sri.changed_fields->'stage_name'->>'to' = 'Closed Won'
   ORDER BY sr.started_at ASC LIMIT 1;
  ```
  Un-pivotable with freeform `data: jsonb`.

- **Rich events.** The orchestrator emits `${entity}.${operation}` with the diff as payload. Subscribers get structured deltas, not full record snapshots.

- **Loopback verification.** After a writeback, the next inbound sync can confirm the expected fields changed and nothing else. Strong regression signal.

- **Drift detection.** A record whose `stage_name` flips between two values over consecutive runs lights up immediately with a `GROUP BY external_id, field HAVING count > N` query.

## Alternatives Considered

### A. V1's freeform `data: jsonb`

Store whatever the strategy wants. Flexible.

- **Pro:** no schema to maintain; strategies can store mode-specific info
- **Con:** not queryable without knowing the shape; every consumer reverse-engineers conventions; silent divergence between integrations
- **Rejected** because the queryability win is large and the convention cost is small.

### B. Separate column per tracked field

`stage_name_before`, `stage_name_after`, `amount_before`, `amount_after`, …

- **Pro:** SQL-native, strongly typed
- **Con:** explodes to N×2 columns, schema churn on every new field, unworkable for custom EAV fields
- **Rejected** immediately.

### C. Separate `sync_field_changes` table

`sync_field_changes (sync_run_item_id, field_name, from_value, to_value)` as rows.

- **Pro:** fully normalized
- **Con:** N changes = N+1 rows per record; expensive to fetch (always a join); no benefit over jsonb for typical queries; hurts insertion throughput
- **Rejected** for throughput reasons; the queryability benefit isn't real at jsonb's speed.

### D. What we chose

jsonb with enforced `{from, to}` structure per field. Normalized-enough for queries, flexible-enough for custom fields, cheap to write.

## Consequences

- Every sync strategy must produce a canonical record the differ can compare against the existing row. Phase 1 differ is deep-equals excluding a small ignore-list (`updated_at`, sync metadata). CDC strategies with `providerChangedFields` can skip deep-equals and trust the provider.
- `sync_run_items` can grow fast. Retention policy: keep 30 days hot, archive older to cold storage (Phase 2+). Skip writing items for `noop`/`noop_loopback` unless a debug flag is set.
- Event emission happens after DB commit (transactional outbox pattern, already provided by codegen's events subsystem).
- Phase 1 implementation uses this schema; Phase 2 extracts it into the sync subsystem; Phase 2b contributes it upstream.

## Migration / Back-compat

None — these are new tables in a greenfield schema. The existing `integrations` row survives unchanged.
