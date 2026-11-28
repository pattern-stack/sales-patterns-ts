# ADR-0002 — `IChangeSource<T>` Unification

**Date:** 2026-04-19
**Status:** Accepted
**Context spec:** [2026-04-19 Sync Engine Protocols](../../specs/2026-04-19-sync-engine-protocols.md)

---

## Context

Every external-system integration needs to detect changes upstream and apply them locally. Three detection modes exist in practice:

- **Polling** — "give me rows modified since `cursor`" (SFDC `SystemModstamp`, HubSpot `hs_lastmodifieddate`)
- **CDC / streaming** — provider pushes replay-addressable events (SFDC CDC, Stripe events)
- **Webhooks** — provider POSTs a payload per change (Slack, GitHub, generic REST)

V1 (the previous app) modeled these as three separate domain ports:

- `IEntityPoller.pollUpdatedRecords(...)` for polling
- `ISyncCdcEventRepository` for CDC staging + a separate processor
- Bespoke webhook handlers per provider

Each pathway carried its own orchestration, audit logic, and retry semantics — which led to copy-paste between them and made it hard to reason about sync as one concept.

## Decision

**We unify the three modes behind a single port, `IChangeSource<T>`.** Strategies remain typed and mode-specific, but they all produce the same `Change<T>` output shape and hand it to a single shared orchestrator.

```ts
interface IChangeSource<T> {
  listChanges(subscription: SyncSubscription): AsyncIterable<Change<T>>;
}

interface Change<T> {
  externalId: string;
  operation: 'created' | 'updated' | 'deleted';
  record: T;
  cursor: unknown;
  source: 'poll' | 'cdc' | 'webhook';
  dedupKey?: string;
  providerChangedFields?: string[];
}
```

Per-mode differences are expressed as **metadata on the `Change<T>` record** (`source`, `dedupKey`, `providerChangedFields`), not as separate ports. Provider-specific concerns (scheduling, rate-limiting, ack contracts, credential refresh) stay inside the strategy classes, not in the port.

## Compromises Considered

### What we lose by unifying

1. **Mode-specific replay semantics get flattened.** Polling "don't advance cursor on failure," CDC "dedup by replay_id," webhook "dedup by event_id + handle provider retries." The orchestrator has to branch or push this into the adapter. Mitigation: `dedupKey` on `Change<T>` + subscription-addressed cursor cover both cases uniformly; mode-specific replay stays in the strategy.

2. **Backpressure / pacing is mode-specific.** Poll = caller-paced (cron). CDC = provider-paced. Webhook = provider-paced + retry storms. Mitigation: webhooks don't drive the orchestrator synchronously — webhook handlers enqueue to an inbound staging table (deferred; see spec Phase 4), and a drain job runs the same orchestrator. Poll strategies run on cron. Both look the same to `ExecuteSyncUseCase`.

3. **Error surface differs.** Poll failures = re-run window. CDC failures = replay-from-id. Webhook failures = provider retries. Mitigation: strategies own error classification + retry; orchestrator records per-item status in `sync_run_items`.

4. **Cursor shape is mode-specific.** `{ systemModstamp }` vs `{ replayId }` vs `{ lastEventId, watermark }`. Mitigation: `Cursor = unknown` at the port seam; typed within each strategy; persisted as `jsonb`. Same pattern v1 used for `SyncSubscription.cursor`.

5. **Debugging gets muddier if run logs look identical across modes.** Mitigation: `SyncRun.action: 'poll' | 'cdc' | 'webhook' | 'manual' | 'writeback'` sourced from `Change<T>.source`. Every run log self-identifies.

### What we gain

1. **One orchestration loop in the codebase** — diff, loopback, upsert, audit, emit. Bug fixes and improvements benefit every integration.

2. **Uniform testing.** Fake `IChangeSource` → exercise the pipeline without caring which mode the real one is.

3. **Mode migration is invisible.** If a provider later offers webhooks for data we currently poll (or vice versa), swap the strategy — no orchestrator change.

4. **Adapter minimalism.** Strategies implement `listChanges()`; nothing else. They don't need to know about run logs, fingerprints, events, or the audit model.

5. **Composability.** Decorators (retry, rate-limit, dedup, logging) wrap `IChangeSource<T>` generically. Impossible across three separate ports.

## Alternatives Considered

### A. Keep v1's three separate ports

Three ports: `IPollSource<T>`, `ICdcSource<T>`, `IWebhookSource<T>`. Each backed by its own orchestrator.

- **Pro:** preserves mode-specific semantics in types; no mitigation needed
- **Con:** three copies of the orchestration loop; each one grows independently; hard to migrate a provider between modes
- **Rejected because:** the orchestration code is 80%+ identical across modes. V1 proves this — much of its sync logic duplication traces to this split.

### B. One port, but `Change<T>` carries no provenance

Unify completely, treat every change as identical.

- **Pro:** simpler types
- **Con:** can't distinguish run types in the audit trail; can't skip deep-equal when CDC already told us which fields changed; webhook dedup has nowhere to live
- **Rejected because:** the metadata is cheap (~3 optional fields) and unlocks real capability.

### C. Single port, mode-specific strategies, stop there

What we chose. Adopted.

## Consequences

- `ExecuteSyncUseCase<T>` is written once and is the only sync loop in the codebase.
- Each integration implements 1–N strategy classes (one per mode per provider) that each bind one `IChangeSource<T>`.
- When a new detection mode emerges (e.g. "subscribe-via-MQTT-event-bridge"), add a new strategy that implements `IChangeSource<T>` — orchestrator is unchanged.
- The mitigation list above (especially inbound staging for webhooks) is load-bearing. Phase 4 of the spec must land before webhook strategies can ship.

## When to Revisit

Break the unification back out if:

1. A specific webhook provider accumulates enough unique concerns (signing verification that affects pipeline semantics, per-event ack contracts, provider-specific retry metadata) that the strategy class exceeds the orchestrator's LOC by 3x+.
2. Two real integrations hit the same mitigation seam (e.g. both need different replay semantics than `dedupKey` can express).
3. Someone wants mode-specific static analysis — e.g. "the type system should forbid polling a webhook-only provider."

None of these are on the horizon. Revisit when a specific integration demands it, not prophylactically.
