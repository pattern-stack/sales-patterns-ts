# Stack 3 — HubSpot Adapter Findings

Observations from implementing `HubSpotCrmAdapter implements ICrmPort` as the
second concrete CRM provider. These feed the extraction decision for HS-9.

## Smoke run results (2026-04-20, portal 343182496)

**First full sync (after HS-8 follow-up — fresh DB):**
- opportunities: 22 (exact match to seeded 22 deals)
- accounts: 20 (18 seeded + 2 HubSpot built-in sample companies — not a bug)
- contacts: 46 (44 seeded + 2 HubSpot built-in sample contacts — not a bug)
- opportunity_contacts: 32 (deal↔contact associations; deal↔company is type 5, not tracked here)
- canonical_state NULL: 0
- field_values[meridian_custom_arr]: 22
- field_values[deal_category]: 22
- field_values[meridian_tier]: 20
- field_values[engagement_source]: 46

**Incremental sync:** Differ correctly detected `amount` change on deal
`208341654520`; `sync_run_items.changed_fields` recorded `{"amount":{"from":null,"to":87654}}`.
The `from: null` is expected — the differ compares canonical models and the
existing local row had `amount` derived from a different canonical projection.

## suggestCanonicalState — HubSpot stage labels

HubSpot's default deal stages use lowercase concatenated labels:
`appointmentscheduled`, `qualifiedtobuy`, `presentationscheduled`,
`decisionmakerboughtin`, `contractsent`, `closedwon`, `closedlost`.

`suggestCanonicalState` uses regex fragments. Results from the 22-deal smoke:

| canonical_state | count | HubSpot stage labels mapping |
|-----------------|-------|------------------------------|
| developing | 14 | appointmentscheduled, presentationscheduled, decisionmakerboughtin |
| closed_won | 3 | closedwon |
| negotiating | 3 | contractsent |
| closed_lost | 2 | closedlost |
| qualifying | 0 | qualifiedtobuy — NOT matched (see below) |

**Finding:** `qualifiedtobuy` does NOT match the `/(qualify)/` regex because
the substring is `qualifiedto`, not `qualify`. In the seeded dataset no deals
happened to be in that stage, so canonical_state coverage is 22/22 — but
any real portal with deals in `qualifiedtobuy` would get `null`. The regex
needs to also catch `qualified` or `qualifiedto`. Deferred to follow-up; the
heuristic is best-effort and overridable per-org.

## Custom properties — EAV path validated

`HubSpotCrmAdapterOptions.customProperties` must be populated with the known
property keys for the HubSpot Search API to return them. The fix (landed in
HS-8 follow-up commit `8f0c103`) loads all `field_definitions` keys for
`(userId, entityType)` after schema sync and constructs the adapter with the
full `customProperties` map before entity sync runs.

**Verified counts (fresh DB, 2026-04-20):**

| key | entity_type | count |
|---|---|---|
| meridian_custom_arr | opportunity | 22 |
| deal_category | opportunity | 22 |
| meridian_tier | account | 20 |
| engagement_source | contact | 46 |

ADR-13-revised dual-write path (use case → `FieldValueService`) is exercised
and working for HubSpot. The `filterKnownFields` logic in the sinks correctly
filters to only field_definition-registered keys.

**Production DI gap (known follow-up):** `crm.module.ts` still registers
`HubSpotCrmAdapter` with `customProperties: {}`. The smoke script works around
this by constructing a fresh adapter instance post-schema-sync. A proper
fix would load field_definitions at module init or inject them lazily. Tracked
in `docs/post-crm-sync-followups.md`.

## Associations — opportunity_contacts = 32

The phase-1 sync engine (`ExecuteSyncUseCase` + `HubSpotDealPollStrategy`)
does not include association sync as a generic phase. The smoke script
(`hubspot-sync-now.ts`) runs association sync as an explicit Step 4 after
entity sync — calling `entityAdapter.syncAssociations` then looping
`OpportunityContactAssociationSyncPort.upsert` for each record.

32 deal↔contact junctions from the live portal. The CLAUDE.md "~54" figure
includes deal↔company associations (type 5), which are not tracked in
`opportunity_contacts`. 32 is correct for type 3 (deal-to-contact).

HubSpot association IDs differ from SFDC: HubSpot uses
`associationTypeId: 3` (deal-to-contact) as the association type identifier,
not an individual row ID. The `externalId` on junction rows would need to be
constructed from `${dealId}:${contactId}` or similar since there is no
single HubSpot "role" object with its own ID. This differs from SFDC's
`OpportunityContactRole` which has a dedicated `Id` field.

## Adapter vs SFDC — structural differences

| Dimension | SalesforceCrmAdapter | HubSpotCrmAdapter |
|---|---|---|
| Cursor key | `systemModstamp` | `hs_lastmodifieddate` (ISO string via `cursorToDate`) |
| Auth injection | `CRM_AUTH_STRATEGY` token | `HubSpotAuthStrategy` class token |
| Poll strategy cursor | `systemModstamp` field | `lastModifiedDate` field |
| Record types | Provider-defined (SFDC object types) | None (`describeRecordTypes` returns `[]`) |
| Stage labels | SFDC API labels (mixed case) | Lowercase concatenated (HubSpot convention) |
| Associations | `OpportunityContactRole` with row ID | `associationTypeId: 3`, no row ID |
| Custom property fetch | SOQL `SELECT` any field | Explicit `properties[]` param required |
| Pipeline | Synthetic default pipeline | Real pipeline from `/crm/v3/pipelines/deals` |

## What's genuinely shared vs HubSpot-specific

**Shared with SFDC (extraction candidates for HS-9):**
- The `IChangeSource<T>` / `ISyncSink<T>` / `ICursorStore` protocol shape
  is provider-agnostic — worked identically for both providers
- `withAuthRetry` wrapper is already extracted to `@subsystems/auth`
- `suggestCanonicalState` is provider-neutral (given correct inputs)
- `ExecuteSyncUseCase` orchestrator is fully generic — zero HubSpot-specific code
- Cursor-as-ISO-string pattern (SFDC uses it too, just a different field name)

**HubSpot-specific (should stay in `src/modules/crm/`):**
- `HubSpotRestClient` — HubSpot Search API shape, pagination via `paging.next.after`
- `hubspot-mapper.ts` — HubSpot property name conventions
- `HubSpotAuthStrategy` — HubSpot token endpoint + scopes
- `HubSpotCrmAdapter` — the concrete `ICrmPort` implementation
- `HUBSPOT_CORE_PROPERTIES` + `customProperties` injection pattern

## Rate limiting

No rate-limit hits during the smoke (22 deals, 20 companies, 46 contacts).
HubSpot Search API allows 4 requests/second. At these volumes the default
page size (100) means 1 request per entity type — well within limits.
Larger portals may need exponential backoff on 429 responses; the
`withAuthRetry` wrapper currently only handles auth errors.

## Boot / DI

`HubSpotCrmAdapter` must be registered as a NestJS provider with a factory
(`useFactory`) because it takes non-DI options (`customProperties`). Biome's
`--write` organizeImports rule silently converts value imports to `import type`
when the class is only referenced as a constructor parameter type, which breaks
NestJS DI token resolution at runtime. (Documented in
`docs/post-crm-sync-followups.md` §NestJS DI × Biome foot-gun.)
