# Runbook — Event-to-Job Bridge

Operator guide for the bridge subsystem that fans out domain events to
durable jobs via the `bridge_delivery` ledger (ADR-023, shipped via
`@pattern-stack/codegen@0.2.0`). Focused on the day-to-day ops:
observability, trigger renames, and interpreting warnings.

Scope: CRM-side consumer operations. For framework-internal behavior
(handler registration, reserved pools, facade-vs-drain collision) see
upstream `/Users/dug/Projects/codegen-patterns/docs/CONSUMER-SETUP.md`
§Bridge subsystem and ADR-023.

---

## Sampler

`BridgeMetricsReporter` (`src/shared/observability/bridge-metrics.reporter.ts`)
logs `bridge_delivery` transition counts every tick.

- Default cadence: **60 seconds**
- Configurable via env: `BRIDGE_METRICS_INTERVAL_MS` (minimum `1000`)
- Window: `[lastTickAt, now)` on `COALESCE(delivered_at, attempted_at)`,
  so terminal `skipped` / `failed` rows without a `delivered_at` are
  still captured
- Join: `bridge_delivery` ⋈ `domain_events` on `event_id` to surface
  `event.type` in the log line

### Log shapes

**Empty tick (heartbeat):**
```
bridge_metrics tick=empty window=[2026-04-22T14:23:00.000Z..2026-04-22T14:24:00.000Z]
```

**Tick with activity:**
```
bridge_metrics tick window=[2026-04-22T14:23:00.000Z..2026-04-22T14:24:00.000Z]
  totals={"delivered":14,"skipped":2}
  detail=[crm_entity_persisted|delivered=14 crm_entity_persisted|skipped:predicate_false=2]
```

One log line per tick, kept single-line so log-aggregation tools can
parse it without multi-line joining.

### Interpretation

- `totals.delivered` — wrapper successfully spawned the user job.
  Healthy state.
- `totals.skipped` with `detail=... |skipped:trigger_unregistered=N` —
  see §Trigger rename below. Non-zero means a rename left orphans OR
  an event type has no current trigger in `bridgeRegistry`.
- `totals.skipped` with `|skipped:predicate_false=N` — `when:` filter
  returned false. Expected if the trigger has a `when:` clause;
  investigate only if the rate is surprising.
- `totals.skipped` with `|skipped:event_row_missing` or
  `|skipped:delivery_row_missing` — defensive paths; should be zero.
  Non-zero suggests manual ops cleanup or FK integrity issue.
- `totals.failed` — wrapper exhausted retry policy (3 attempts by
  default). Rows stay in `bridge_delivery.status='failed'` with
  `error` populated. Requires operator attention; see §Failed deliveries.
- Heartbeats only (`tick=empty`) over extended periods — normal when
  no events of interest flow; or signal that producers are quiet,
  triggers aren't registered, or the events subsystem is down.
  Cross-check with `domain_events` producer volume.

---

## Queries

Run against the primary Postgres (see `.env` for `DATABASE_URL`).

### Status breakdown, last hour

```sql
SELECT
  bd.status,
  de.type AS event_type,
  bd.skip_reason,
  COUNT(*) AS count
FROM bridge_delivery bd
JOIN domain_events de ON de.id = bd.event_id
WHERE COALESCE(bd.delivered_at, bd.attempted_at) > now() - INTERVAL '1 hour'
GROUP BY bd.status, de.type, bd.skip_reason
ORDER BY count DESC;
```

### Pending deliveries (workload queue depth)

```sql
SELECT
  de.type AS event_type,
  bd.trigger_id,
  COUNT(*) AS pending
FROM bridge_delivery bd
JOIN domain_events de ON de.id = bd.event_id
WHERE bd.status = 'pending'
GROUP BY de.type, bd.trigger_id
ORDER BY pending DESC;
```

Use this before a trigger rename — non-zero `pending` against the
to-be-renamed `trigger_id` means drain-and-wait is required.

### Failed deliveries with error detail

```sql
SELECT
  bd.id,
  de.type AS event_type,
  bd.trigger_id,
  bd.attempted_at,
  bd.error
FROM bridge_delivery bd
JOIN domain_events de ON de.id = bd.event_id
WHERE bd.status = 'failed'
ORDER BY bd.attempted_at DESC
LIMIT 50;
```

### Orphaned skips by rename (`trigger_unregistered`)

```sql
SELECT
  de.type AS event_type,
  bd.trigger_id AS orphaned_trigger,
  COUNT(*) AS count,
  MIN(bd.attempted_at) AS first_seen,
  MAX(bd.attempted_at) AS last_seen
FROM bridge_delivery bd
JOIN domain_events de ON de.id = bd.event_id
WHERE bd.status = 'skipped' AND bd.skip_reason = 'trigger_unregistered'
GROUP BY de.type, bd.trigger_id
ORDER BY count DESC;
```

Points directly at the rename that orphaned rows. `trigger_id` format
is `<jobType>#<triggerIndex>` and is emitted by codegen
(`runtime/subsystems/bridge/generated/registry.ts`).

---

## Trigger rename (drain-then-rename procedure)

ADR-023 §Trigger rename: renaming a `@JobHandler` class or moving a
`triggers:` entry changes its stable `trigger_id` (`<jobType>#<index>`).
Any rows inserted under the old id will mark `skipped` with
`skip_reason='trigger_unregistered'` after the rename — the work is
lost, not retried.

**Drain-then-rename:**

1. Stop producing the relevant event (pause the calling use case, or
   accept the window of non-producers depending on severity).
2. Wait for `pending` count to reach zero for the affected
   `(event_type, trigger_id)` — use the Pending-deliveries query above.
3. Rename / move the `@JobHandler` + `triggers:` entry.
4. `bun codegen gen-all` — refreshes `bridgeRegistry` with the new
   `trigger_id`.
5. Deploy the renamed handler.
6. Resume producing the event.
7. Watch the sampler log for `trigger_unregistered` spikes for the
   next few ticks; zero is the healthy state.

**Post-rename cleanup:** orphaned rows stay in `bridge_delivery` with
`status='skipped'` and `skip_reason='trigger_unregistered'` forever
(until upstream BRIDGE-10 retention sweep lands — see
`pattern-stack/codegen-patterns#173`). They are safe to leave; they
do not retry and do not block new deliveries.

---

## Null-direction warning

`BridgeOutboxDrainHook` logs once per process:

```
Skipping bridge fanout for events with null/unknown direction.
event.id=<uuid> event.type=<type> direction=null.
The wrapper pool is derived from direction (events_<direction>);
publishers must use TypedEventBus.publish() so direction is stamped
on the outbox row.
```

**Interpretation:** a producer bypassed `TypedEventBus.publish()` and
went straight to `IEventBus.publish()`, leaving `metadata.direction`
unset. The bridge cannot route the wrapper job (there is no
`events_<null>` pool), so fanout is skipped for that event. In-process
subscribers (Tier 1 `@OnEvent`) still fire; the outbox row still
stamps `processed_at`. Only the durable Tier-3 fanout is lost.

**How to fix:**

1. Find the producer. Cross-check against
   `docs/bridge-migration-map.md` §Null-direction producers — the
   Phase B audit enumerated the CRM's producers and verified all route
   through `TypedEventBus`. A new null-direction warning means a new
   producer was added without using the typed bus.
2. `grep -rn "eventBus\.publish\|events\.publish" src --include='*.ts'` —
   every match outside `src/shared/subsystems/` and `src/shared/base-classes/`
   should use `TypedEventBus.publish(type, aggregateId, payload, opts)`
   rather than raw `IEventBus.publish(event)`.
3. Note: `src/shared/base-classes/lifecycle-events.ts` uses raw
   `IEventBus.publish` by design (lifecycle event types aren't in
   `eventRegistry`), but stamps `metadata.direction='change'` and
   `tenantId` manually — those events do NOT trigger this warning.

---

## Failed deliveries

`bridge_delivery.status='failed'` means the wrapper job exhausted its
retry policy (3 attempts, exponential backoff, 250ms base). No further
automatic retry. The user job was never spawned.

**Triage:**

1. Inspect `bd.error` — structure mirrors `job_run.error`; should
   include the thrown message and stack.
2. Common causes:
   - User job's `map:` callback threw (e.g. referenced a field the
     event payload didn't have).
   - `when:` callback threw (same shape).
   - Orchestrator `start()` transient infra issue (rare — usually
     retries absorb this).
3. Fix the upstream code; retrying the same delivery manually is not
   supported today — you would re-emit the event or accept the loss.

---

## Links

- ADR-023 (Event-to-Job Bridge):
  `/Users/dug/Projects/codegen-patterns/docs/adrs/ADR-023-event-to-job-bridge.md`
- Upstream consumer guide: `/Users/dug/Projects/codegen-patterns/docs/CONSUMER-SETUP.md` §Bridge
- Migration map (Phase B audit): `docs/bridge-migration-map.md`
- Retention sweep (pending upstream):
  [`pattern-stack/codegen-patterns#173`](https://github.com/pattern-stack/codegen-patterns/issues/173)
- CLI dist gap: [`pattern-stack/codegen-patterns#184`](https://github.com/pattern-stack/codegen-patterns/issues/184)
