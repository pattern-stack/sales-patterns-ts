# Stack 4 — Outbound Close-Out Findings

Observations from implementing HubSpot outbound writes (parity with SFDC)
and writing bidirectional smoke scripts for both providers.

**Status (2026-04-20):**
- HubSpot outbound: **live-verified end-to-end** against portal 343182496.
  `bun scripts/hubspot-write-smoke.ts` passes all 5 assertions (update
  succeeds, readback matches, fingerprint recorded, single-shot clear,
  revert).
- SFDC outbound: **unit-tested only**. Live smoke blocked on expired
  refresh token in v1's DB (couldn't extract live-credential path) —
  revisit when an SFDC sandbox is freshly connected either via v2's
  OAuth flow or a v1 reauth. Adapter `create/update/updateMany` paths
  are covered in `salesforce-crm.adapter.test.ts`.

**Side finding (incidental):** `IntegrationBrokenError` propagates
cleanly through `withAuthRetry` when the refresh itself fails — the
signal surfaces as a typed error rather than silently looping. Observed
while attempting the SFDC smoke with v1's expired tokens.

## What shipped

### HubSpot outbound (parity with SFDC)

`HubSpotCrmAdapter.create / update / updateMany` (previously stubs):

- `create` → `POST /crm/v3/objects/{deals|companies|contacts}` with coerced
  `properties` body.
- `update` → `PATCH /crm/v3/objects/{type}/{id}`.
- `updateMany` → `POST /crm/v3/objects/{type}/batch/update`, chunks at 100
  inputs (HubSpot cap).
- `syncCapabilities.outbound` flipped from `[]` to `['single', 'batch']`.

New HubSpot REST client methods: `updateContact`, `updateDeal`, `batchUpdate`.

### Value coercion

HubSpot properties are `string | number` only. `coerceProperties(fields)`
in the adapter handles:

| Input | Output |
|---|---|
| `string` / `number` | pass-through |
| `boolean` | `"true"` / `"false"` |
| `Date` | ISO string |
| `null` / `undefined` | `""` (clears property on PATCH per HS convention) |
| object / array | JSON-stringified (avoid — HS has no native complex type) |

This is an asymmetry vs SFDC, which passes `fields: Record<string, unknown>`
straight through (jsforce handles conversion). Noted below.

### Smoke scripts

- `scripts/hubspot-write-smoke.ts` — patch amount on latest HubSpot deal,
  read back, verify fingerprint recorded + single-shot cleared, revert.
- `scripts/sfdc-write-smoke.ts` — same shape against latest SFDC opportunity.

Both run in-process (fingerprint store is in-memory per-process, so
write + echo-check must share one boot).

## SFDC vs HubSpot — outbound asymmetries

| Dimension | SFDC | HubSpot |
|---|---|---|
| Value type | `Record<string, unknown>` pass-through | Coerced to `string \| number` |
| Batch endpoint | Bulk API 2.0 (CSV, async job) at ≥200 rows | `/batch/update` (JSON, sync) capped at 100 |
| Clear property | `null` | `""` |
| Boolean | native | stringified `"true"` / `"false"` |
| Date | native ISO via jsforce | ISO string |
| Partial failure semantics | Bulk returns row-level results | Batch returns all-or-nothing for the batch |

None of these leak through `ICrmPort` — the port contract
(`fields: Record<string, unknown>`) is stable. Adapters handle the
provider-specific coercion internally. This validates ADR-8 (single
`fields` bag) for outbound as well as inbound.

## Loopback — end-to-end verified

Inbound wiring confirmed intact post-subsystem extraction:
`src/subsystems/sync/runtime/execute-sync.use-case.ts:130-141` calls
`isLoopbackEcho` against the fingerprint store passed in by
`SyncCrmEntitiesUseCase`. Integration test
`loopback-integration.test.ts` covers:

1. Echo suppressed when outbound fingerprint matches inbound record.
2. Inbound with different fields persists normally (fingerprint mismatch).
3. Single-shot clear — second inbound with same payload persists (the
   fingerprint is one-use).

All three pass against the extracted `@subsystems/sync` runtime.

## Known gaps / deferred

### Per-integration write dispatch (HubSpot DI gap)

`CrmModule` wires `WriteCrmFieldUseCase` with `SalesforceCrmAdapter`
hardcoded as the adapter (`crm.module.ts:388-405`). For HubSpot writes
via DI, the module factory needs the same per-integration dispatch that
HS-7 introduced for poll strategies — key on `integrations.provider` and
select the right adapter.

Current HubSpot smoke works around this by constructing its own
`WriteCrmFieldUseCase` with the HubSpot adapter directly. Production
needs proper dispatch. Tracked as follow-up.

### Association writes — blocked on port model

Both adapters' association write paths remain unimplemented. SFDC
`OpportunityContactRole` has a row ID (would work); HubSpot associations
have no row ID (synthesized `${dealId}:${contactId}` doesn't survive
delete/recreate). Proper fix = ADR-11 temporal junctions — see
`docs/post-crm-sync-followups.md` §"Association identity model".

Stack 4 scope was entity fields only; associations deferred.

### No REST surface

`WriteCrmFieldUseCase` has no controller. It's reachable only from
in-process callers (smoke scripts, future domain-event handlers). REST/MCP
exposure is a separate decision (auth model, permissions, rate limits)
and wasn't required to prove the path.

### Production loopback store is still in-memory

`StubLoopbackFingerprintStore` is the only backend. Cross-process writes
(worker → API, web → worker) won't share fingerprints. Redis-backed
store is on the post-sync follow-up list and becomes a real gap the
moment writes move out-of-process.

## Extraction verdict

No new extraction opportunities surfaced. Write-path code in both
adapters is thin (8-10 lines per method) and the asymmetries are
genuinely provider-specific. `WriteCrmFieldUseCase` itself is already
provider-agnostic — it's just `adapter.create/update/updateMany` +
fingerprint recording.

Stack 4 doesn't feed the Stack H upstream extraction agenda.
