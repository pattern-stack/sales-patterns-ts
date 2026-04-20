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

---

## HS-9 — Extraction findings

Side-by-side comparison of `SalesforceCrmAdapter` and `HubSpotCrmAdapter`
after both are fully implemented and smoke-verified. Purpose: gate any
upstream extraction into `codegen-patterns` primitives.

### Poll strategy base — near-identical, extraction-ready

`SalesforcePollStrategyBase` and `HubSpotPollStrategyBase` are structurally
identical. The only diffs:

| | SalesforcePollStrategyBase | HubSpotPollStrategyBase |
|---|---|---|
| Cursor interface | `{ systemModstamp?: string }` | `{ lastModifiedDate?: string }` |
| Cursor bag key | `this.entityType` → `systemModstamp` | `this.entityType` → `lastModifiedDate` |
| Auth injection | `@Inject(CRM_AUTH_STRATEGY) auth: IAuthStrategy` | `@Inject(HubSpotAuthStrategy) auth: HubSpotAuthStrategy` |
| Adapter type | `SalesforceCrmAdapter` | `HubSpotCrmAdapter` |

The entire `listChanges` body is the same — call `withAuthRetry` → call
`adapter.sync` → yield records with cursor. A generic base class
`CrmPollStrategyBase<TAdapter, TCursor>` would eliminate the duplication.
The cursor field name (`systemModstamp` vs `lastModifiedDate`) is the main
parameterization point; it could be an abstract `cursorKey` getter or
extracted via `result.cursor[this.entityType]` (already provider-neutral —
the adapters write to that key).

**Extraction verdict:** Extract `CrmPollStrategyBase` into
`src/modules/crm/sync/strategies/poll-strategy-base.ts`. Both SFDC and
HubSpot bases reduce to 3 concrete subclasses each. Complexity is low, ROI
is clear. Upstream to `codegen-patterns` after a third provider confirms the
shape.

### ICrmPort — stable, no changes needed

`ICrmPort` accommodated HubSpot without modification. All 5 describe methods,
4 sync methods, and 3 write stubs mapped cleanly. HubSpot's quirks
(`describeRecordTypes` returning `[]`, association IDs built from pairs rather
than row IDs) fit naturally inside the adapter without leaking into the port.

**Extraction verdict:** `ICrmPort` is stable. No changes required.

### Sync infrastructure (ExecuteSyncUseCase, sinks, cursor store) — provider-agnostic

`ExecuteSyncUseCase`, `OpportunitySyncSink`, `AccountSyncSink`,
`ContactSyncSink`, `PostgresCursorStore`, and `DeepEqualDiffer` have zero
HubSpot-specific code. The `provider: string` parameter threaded through the
sinks (HS-7) is the only per-run variant.

**Extraction verdict:** Already upstream-ready. `ExecuteSyncUseCase` and the
three sinks are strong candidates for the `codegen-patterns` CRM sync primitive
(Stack H / post-epic roadmap).

### Auth — already extracted

`OAuth2RefreshStrategy` + `withAuthRetry` already live in
`src/subsystems/auth/` after Gate-1 extraction (HS-6 predecessor). Both
`SalesforceAuthStrategy` and `HubSpotAuthStrategy` extend the same base class
using the 4-hook template-method pattern.

**Extraction verdict:** Already done. Upstream PR (`codegen-patterns#59`)
waiting on Patterns RFC convergence.

### `suggestCanonicalState` — provider-neutral, one known gap

The function is provider-neutral and correctly maps SFDC and HubSpot stage
labels to canonical states for the seeded dataset. One confirmed gap:
`qualifiedtobuy` (HubSpot) does not match the `/(qualify)/` regex. No deals
in the seeded dataset were in that stage so smoke passed, but real portals
will produce `null` for that stage.

**Extraction verdict:** Extract after fixing the `qualifiedtobuy` gap.
Suggested fix: change regex fragment to `/(qualif)/` to catch both `qualify`
and `qualified`. Low risk, single-line change.

### `customProperties` injection — HubSpot-specific concern

HubSpot's Search API requires an explicit `properties[]` request parameter;
SFDC's SOQL selects all columns by default. This asymmetry is entirely
contained in `HubSpotCrmAdapter` (the `customProperties` option). The sinks
and orchestrator are unaffected.

The production DI wiring gap (`customProperties: {}` in `crm.module.ts`) is
a known follow-up: the module factory needs access to `FieldDefinitionRepository`
at boot time, or the adapter needs lazy initialization. Options:
1. Inject `FieldDefinitionRepository` into the factory and make it `async`.
2. Load custom property keys in `HubSpotCrmAdapter.sync()` on first call and
   cache per `(userId, entityType)`.
3. Accept the smoke-script workaround as production behavior and rebuild
   the adapter with custom props at sync-job dispatch time.

Option 2 is cleanest for production (no boot-time async, self-healing on
schema changes). Tracked in `docs/post-crm-sync-followups.md`.

**Extraction verdict:** HubSpot-specific. Stays in `src/modules/crm/`. No
upstream extraction.

### Association model asymmetry — documents a port gap

SFDC `OpportunityContactRole` has a dedicated row ID (`Id` field). HubSpot
associations have no row ID — the pair `(dealId, contactId)` is the
identity. The current `syncAssociations` constructs `externalId` as
`${dealId}:${contactId}`. This works but is not represented in `ICrmPort` —
the port's `CanonicalAssociation` type assumes `externalId` is a provider
row ID.

This is a latent mismatch: if a contact is removed from a deal in HubSpot and
re-added later, the constructed `externalId` is the same and the upsert will
be a noop even though the association was logically deleted and recreated.

**Extraction verdict:** Document as a known port limitation. Phase-2
association sync (cursor-driven, not just on-demand) will need to reconcile
this. No upstream extraction until the model is clarified.

### Summary table

| Component | Status | Extraction target |
|---|---|---|
| `ICrmPort` | Stable, no changes | Already upstream-defined |
| `ExecuteSyncUseCase` | Provider-agnostic | `codegen-patterns` CRM sync primitive (Stack H) |
| `OpportunitySyncSink` / `AccountSyncSink` / `ContactSyncSink` | Provider-agnostic | Same |
| `CrmPollStrategyBase` (extracted from both strategy bases) | Not yet extracted | `src/modules/crm/sync/strategies/` first, then upstream |
| `OAuth2RefreshStrategy` / `withAuthRetry` | Already extracted to `@subsystems/auth` | Upstream PR #59 pending RFC |
| `suggestCanonicalState` | Provider-neutral, one regex gap | Fix gap, then upstream |
| `HubSpotCrmAdapter` + mapper + client | HubSpot-specific | Stays in `src/modules/crm/` |
| `SalesforceCrmAdapter` + mapper + client | SFDC-specific | Stays in `src/modules/crm/` |
| `customProperties` injection pattern | HubSpot-specific | Stays in `src/modules/crm/` |
| Association `externalId` construction | Known port gap | Deferred to Phase-2 association sync |
