# Config-Driven Change Sources

**Date:** 2026-04-26
**Status:** Draft — for review + upstream RFC
**Author:** Doug + Claude
**Supersedes (in part):** the per-entity decomposition convention encoded by `pattern-stack/codegen-patterns` ADR-0002 ("one strategy class per `(provider, mode, entity)` tuple")
**Supplements:** [CRM Sync Engine Overhaul](2026-04-16-crm-sync-engine-overhaul.md), [CRM Sync convergence](2026-04-25-converge-crm-sync-on-subsystem.md)

---

## Problem

Today every `(provider, mode, entity)` triple is a hand-authored class implementing `IChangeSource<T>`. Convergence PR #55 introduced three HubSpot poll change-source classes; #58 mirrors three more for Salesforce. Each concrete class is six lines of body — sets `entityType` + `label`, calls `super()`. The base does all real work.

Adding a third provider means six more classes. Adding a non-CRM domain (transcripts, contracts, etc.) means six classes per provider for that domain. The class count grows multiplicatively, but the *information* in each class is one string per discriminator.

The detection mechanism (cursor read → adapter call → yield → cursor advance) is universal. The variation is data: which watermark column, which fields to project, which filters to apply. We're encoding data as classes.

## Goal

Detection methods become **YAML config alongside other adapter-type configs** (`field_mapping`, `remote_entity`, etc.). The sync subsystem ships three runtime primitives — one per detection mode — that consume the config and produce `IChangeSource<T>` instances. App-specific concerns (loopback prefilter, field-stability filtering, telemetry) compose as middleware on the primitive. Codegen wires one instance per logical tuple via factory.

After this lands, adding a fourth provider is YAML + an adapter callback. Adding a fifth domain is the same. Zero new change-source classes. The "per-entity" decomposition becomes a logical concern of the subscription row, not a physical concern of the code tree.

## Non-Goals

- **Replacing `IChangeSource<T>`.** The interface stays. We're standardizing the *implementations*.
- **Fully data-driven adapters.** Adapter implementations stay code (rate limiting, pagination, error handling, auth quirks are real). The change source is what's being templated, not the adapter.
- **Cross-provider polyglot detection.** Each `(provider, entity)` picks one detection mode at a time. Mode switching (poll → CDC) is a config change + a SyncSubscription migration, not a runtime fan-out.

---

## Decision

### D1 — Three runtime primitives in the sync subsystem

The subsystem ships `PollChangeSource<T>`, `CdcChangeSource<T>`, `WebhookChangeSource<T>`. Each is a concrete, instantiable class — not abstract, not generic-bounded. Each implements `IChangeSource<T>` and consumes a typed `DetectionConfig` plus an adapter callback.

```typescript
// src/subsystems/sync/runtime/poll-change-source.ts
export class PollChangeSource<T> implements IChangeSource<T> {
  readonly label: string;

  constructor(
    label: string,
    private readonly config: PollDetectionConfig,
    private readonly fetch: PollFetchCallback<T>,   // adapter-supplied
    private readonly middlewares: ChangeMiddleware<T>[] = [],
  ) { this.label = label; }

  async *listChanges(subscription: SyncSubscription): AsyncIterable<Change<T>> {
    const cursor = readCursor(subscription, this.config.watermark);
    const filters = mergeFilters(this.config.filters, subscription.config);
    for await (const record of this.fetch(cursor, filters)) {
      let change: Change<T> | null = toChange(record, 'poll', this.config.watermark);
      for (const m of this.middlewares) {
        change = await m(change);
        if (change === null) break;   // middleware dropped the record
      }
      if (change !== null) yield change;
    }
  }
}
```

`CdcChangeSource<T>` and `WebhookChangeSource<T>` follow the same shape — different cursor encoding (replay ID vs event timestamp), different fetch callback signature, same yield + middleware loop.

### D2 — Detection config is YAML, alongside `field_mapping`

Schema lives next to existing adapter config in the entity YAML:

```yaml
# entities/opportunity.yaml
sync:
  providers:
    salesforce-crm:
      remote_entity: Opportunity
      detection:
        poll:
          watermark: { field: SystemModstamp, type: datetime }
          select: [Id, Name, Amount, StageName, AccountId, CloseDate, OwnerId]
          filters: []
        cdc:
          channel: /data/OpportunityChangeEvent
          replay_from: latest
          fallback: poll
      field_mapping: { ... }

    hubspot-crm:
      remote_entity: deals
      detection:
        poll:
          watermark: { field: hs_lastmodifieddate, type: datetime }
          select: $properties              # ref to a named field set
          filters:
            - { field: archived, op: eq, value: false }
        webhook:
          subscription: deal.propertyChange
          fallback: poll
      field_mapping: { ... }
```

The `detection` block declares one entry per supported mode. The active mode for a given subscription is selected at subscribe time (per integration, per environment) and stored on `sync_subscriptions.detection_mode`. Modes are interchangeable at the protocol level — all three yield `Change<T>` — so switching modes is a config change, not a code change.

### D3 — Adapter callbacks fulfill the config

Each adapter exposes named callbacks the YAML references. The callback signature matches the detection mode:

```typescript
// src/integrations/adapters/crm/salesforce/salesforce-crm.adapter.ts
@Injectable()
export class SalesforceCrmAdapter implements ICrmPort {
  // ...

  // Poll fetch — referenced from YAML by name
  pollFetch: PollFetchCallback<CanonicalCrmRecord> = async function* (cursor, filters) {
    const soql = buildSoql(this.config.detection.poll, cursor, filters);
    yield* this.restClient.query(soql);
  };

  // CDC fetch — different signature
  cdcFetch: CdcFetchCallback<CanonicalCrmRecord> = async function* (replayId) {
    yield* this.cdcClient.subscribe(this.config.detection.cdc.channel, replayId);
  };
}
```

**App-side:** the adapter exposes one callback per supported mode. **Subsystem-side:** primitives accept those callbacks via the factory.

### D4 — Middleware is composable, app-owned

App-specific concerns — loopback prefilter, field-stability filtering, redaction, telemetry — compose as middleware functions on the primitive:

```typescript
type ChangeMiddleware<T> = (change: Change<T> | null) => Promise<Change<T> | null>;

// dealbrain-side
const loopbackPrefilter = (store: ILoopbackFingerprintStore): ChangeMiddleware<unknown> =>
  async (change) => {
    if (change === null) return null;
    const stored = await store.check(change.record.entityType, change.externalId);
    if (stored?.fingerprint === fingerprintFields(change.record)) {
      await store.clear(change.record.entityType, change.externalId);
      return null;  // drop — own write echoing back
    }
    return change;
  };
```

Wired at instantiation:

```typescript
new PollChangeSource(
  'salesforce-poll-opportunity',
  yamlConfig.detection.poll,
  adapter.pollFetch,
  [loopbackPrefilter(fingerprintStore), fieldStabilityFilter(unstableFields)],
);
```

Middleware order is significant. The framework runs them in declaration order; null-return drops the record. Subsystem ships zero middlewares — every middleware is app code. The subsystem doesn't need to know about loopback, fingerprints, or provider quirks; those are dealbrain's domain.

### D5 — Codegen instantiates one source per logical tuple

Entity YAML declares which `(provider, entity, mode)` tuples exist. Codegen emits a factory that instantiates one `PollChangeSource` (or CDC/webhook) per tuple, wires the adapter callback, attaches the configured middleware list, and registers it with NestJS DI.

Concretely, replacing today's hand-authored:

```
src/modules/crm/sync/change-sources/
  hubspot-poll-base.change-source.ts        ← deleted
  hubspot-poll-opportunity.change-source.ts ← deleted
  hubspot-poll-account.change-source.ts     ← deleted
  hubspot-poll-contact.change-source.ts     ← deleted
  salesforce-poll-base.change-source.ts     ← deleted
  salesforce-poll-opportunity.change-source.ts ← deleted
  salesforce-poll-account.change-source.ts  ← deleted
  salesforce-poll-contact.change-source.ts  ← deleted
```

with one generated file:

```
src/modules/crm/sync/change-sources/
  generated-change-sources.module.ts        ← codegen output
```

containing a NestJS module that registers six injectable instances under stable tokens (`HUBSPOT_POLL_OPPORTUNITY`, etc., or symbol-keyed by tuple).

### D6 — Subscription-level filters

Two integrations on the same provider may need to sync disjoint slices (different pipelines, different owners, different territories). The YAML `detection.poll.filters` is the *default*. `subscription.config` overlays:

```yaml
detection:
  poll:
    watermark: { field: SystemModstamp, type: datetime }
    select: [...]
    filters:
      - { field: PipelineId, op: eq, value: "$config.pipeline_id" }   # bind from subscription.config
      - { field: OwnerId,    op: in, value: "$config.owner_scope" }
```

`PollChangeSource` resolves `$config.X` references against `subscription.config` at fetch time. This composes cleanly with mode-switching: a subscription declares both its detection mode and its slice; the same primitive serves both.

Per-integration filters compose with watermark — the watermark is always part of the predicate; user filters are AND-ed. Adapter callback receives the resolved filter list, not the templates.

### D7 — Package-vs-app ownership

| Concern | Owner | Why |
|---------|-------|-----|
| `IChangeSource<T>` interface | subsystem | already there, stays |
| `PollChangeSource<T>` / `CdcChangeSource<T>` / `WebhookChangeSource<T>` | subsystem | the detection loop is universal — every consumer needs the same shape |
| `DetectionConfig` schema (Zod) | subsystem | so codegen + runtime + IDE autocomplete share one source of truth |
| `ChangeMiddleware<T>` type + `pipe` mechanism | subsystem | composition primitive |
| **Adapter callbacks** (poll fetch, CDC fetch, webhook handler) | app | provider-specific; the adapter is app code |
| **Middlewares** (loopback prefilter, field-stability, redaction, telemetry) | app | app-specific concerns; subsystem ships zero |
| **YAML detection config** (per entity, per provider) | app | data lives next to the entity it describes |
| **Wiring + factory instantiation** | codegen | mechanical from YAML |

The principle: **subsystem owns the universal mechanism; app owns the data, the integration with external systems, and the cross-cutting concerns specific to its domain.** Same model as Pattern Stack families/behaviors — the subsystem ships the abstract shape, the app composes concrete instances.

This split passes the third-consumer test: a hypothetical Pattern Stack consumer (not dealbrain) building a sync engine for *contracts* would consume the same primitives, write its own adapter callbacks, and ship its own middleware (e.g., redaction for PII). Zero subsystem changes needed.

---

## What this means for ADR-0002 upstream

The current upstream convention — "one strategy class per `(provider, mode, entity)` tuple" — was right for the first implementation but encodes a physical decomposition of what is logically a *config* concern. The triple is still the natural unit, but it's expressed as a row in the detection registry, not a class on the file system.

**Proposed amendment to ADR-0002:** "Each `(provider, mode, entity)` is a logical change-source instance. Implementations may consolidate physically — e.g., one factory + one config row per tuple — provided the tuple identity (label, telemetry, lifecycle) is preserved at the instance level."

This reframes the convention as "one instance per tuple" rather than "one class per tuple." The subsystem ships the instance constructor; the app supplies the config.

---

## Migration path

### Phase 0 — spec lands (this doc)

Spec reviewed + merged. Upstream RFC filed against `pattern-stack/codegen-patterns` referencing this spec.

### Phase 1 — subsystem primitives

Upstream PR adds `PollChangeSource<T>` / `CdcChangeSource<T>` / `WebhookChangeSource<T>` to the sync subsystem alongside `IChangeSource<T>`. Adds the `DetectionConfig` Zod schema. Adds `ChangeMiddleware<T>` type + composition. Existing per-tuple classes still work — additive, not replacing.

### Phase 2 — codegen support

Codegen accepts the `sync.providers.<name>.detection` block in entity YAML. Emits the factory module. Existing entity YAMLs are unaffected until they opt in.

### Phase 3 — dealbrain consumes

Dealbrain entity YAMLs (`opportunity.yaml`, `account.yaml`, `contact.yaml`) gain `detection` blocks for both providers. Codegen runs. Hand-authored classes are deleted (~600 LOC across HubSpot + SFDC change sources).

### Phase 4 — non-CRM domains

Transcript adapter (sibling demo #53), contract sync, etc. consume the same primitives via their own YAML. Zero per-tuple class authoring.

---

## Open questions

1. **Cursor encoding per mode.** Poll cursor is `{ lastModifiedAt }`; CDC is `{ replayId }`; webhook is `{ ts }`. Today the protocol declares `cursor: unknown` and each strategy types it internally. Does the YAML schema specify cursor shape per mode (typed), or stays opaque (free-form bag)? Probably typed — codegen needs to know to emit migrations for `sync_subscriptions.cursor` shape.

2. **Mode fallback semantics.** The example YAML shows `cdc: { fallback: poll }`. Is fallback automatic (CDC subscription drops → poll resumes) or manual (admin flips a flag)? Suggest manual for v1; automatic is a Phase 5 follow-up that needs a separate health-check primitive.

3. **Filter expression vocabulary.** `{ field, op, value }` is the simplest possible. Does it scale to nested predicates, OR clauses, function calls? Suggest starting with flat AND-of-predicates; extend when a real use case demands it. Adapter callback receives the resolved list and translates to its own query language (SOQL, search API, GraphQL).

4. **Where does `$properties` resolution live?** The HubSpot example references `$properties` as a named field set. Is that an entity-YAML construct (named fragment), an adapter-config construct, or both? Probably entity YAML — field sets are a domain concern, not a sync concern.

5. **Deprecation timeline for hand-authored sources.** Once Phase 3 lands, do we keep the per-tuple class authoring path for one minor version (back-compat), or hard-delete? Suggest one minor version with deprecation warnings, then delete.

---

## What this does NOT change

- `IChangeSource<T>` interface — same.
- `Change<T>` shape — same.
- The orchestrator (`CrmSyncOrchestrator`) — same. It consumes `IChangeSource<T>` instances; it doesn't care whether they were hand-authored or factory-emitted.
- Sinks (`OpportunitySink`, `AccountSink`, `ContactSink`) — same. The write side stays as-is.
- Subscription rows — gain a `detection_mode` column; otherwise unchanged.
- Loopback fingerprint store — same. It moves from "called inside the change-source class body" to "wired as middleware on the primitive."

---

## Required RFC artifacts

- This spec, merged.
- Upstream RFC at `pattern-stack/codegen-patterns` proposing the three primitives + ADR-0002 amendment.
- Reference implementation in dealbrain (consumed once upstream lands).
- Migration of existing HubSpot + SFDC change sources to the consolidated path (deletion PR).

---

## Appendix — relationship to other in-flight work

- **#55 (CRM sync convergence) — merged.** Provides the orchestrator + sinks + the per-entity change-source pattern this spec proposes to consolidate.
- **#58 (SFDC change sources) — merging.** Mirrors the per-entity pattern for SFDC. Lands the per-entity decomposition for both providers; this spec is the cleanup.
- **#57 (Phase 3 cleanup) — pending.** Deletes the legacy `SyncCrmEntitiesUseCase`. Independent of this spec.
- **App-Defined Patterns (ADR-031, codegen-patterns#142–#145) — shipped Phase 1.** The middleware + factory pattern proposed here aligns with how App-Defined Patterns compose. The change-source factory could itself become a Pattern.
- **Transcript adapter sibling demo (#53).** A pre-this-spec validation that the convergence pattern reuses for non-CRM. Post-this-spec, the validation tightens: same primitives, different YAML, zero new classes.
