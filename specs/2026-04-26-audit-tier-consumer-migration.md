# Audit Tier — dealbrain-v2 consumer migration

**Status:** Plan — companion to upstream `pattern-stack/codegen-patterns#242`
(epic in flight). Sequenced to land **before** AUDIT-3 ships upstream so the
hand-rolled stamping matches the upstream Zod contract byte-for-byte.

## 1. Why this exists now

Upstream PR #219 (merged) defines the audit-tier design. Epic #242 ships the
implementation as five PRs (AUDIT-1..5). Until AUDIT-2/3 land, dealbrain-v2's
hand-rolled `generated/bus.ts` + `generated/registry.ts` are the canonical
emit path here — so the consumer must stamp `tier` locally to avoid a silent
migration when upstream catches up.

The motivating symptom is visible in the events viewer right now: lifecycle
events (`opportunity.updated`, `account.updated`, `*.field_changed`) render
as untagged because `lifecycle-events.ts:122` emits raw without going through
`TypedEventBus`, and the four `crm_sync_*` events render as
`pool: events_change` even though they are observational, not domain
mutations. Both are the same architectural gap from opposite sides.

## 2. Locked decisions (mirror upstream §1)

- **D1.** `tier` is a first-class column on `domain_events` — not metadata
  JSONB. Mirrors EVT-1 Phase A's promotion of `pool`/`direction`.
- **D2.** Bus API stays uniform across tiers. No `AuditEventBus`, no typed
  marker. Codegen registry + bridge guard enforce; subscribe still works.
- **D3.** Binary `domain` / `audit` only. No third tier; `audit` is not a
  junk drawer.
- **D4.** Viewer default is `tier=domain`. `tier=all` toggle visually demotes
  audit rows. No three-way `audit-only` view.
- **D5.** Bridge guard is defense-in-depth. Codegen is primary enforcement.
- **D6 (consumer-only).** Lifecycle events emitted by
  `src/shared/base-classes/lifecycle-events.ts` are audit-tier **by
  definition** — they describe state transitions consumers may *observe*
  but jobs may *not* trigger off. Migrate them to register-and-route through
  `TypedEventBus` so they participate in the same registry/guard discipline
  as everything else. Do **not** band-aid with a `pool: events_change` stamp.

## 3. Scope of the four `crm_sync_*` events

Today in `events/*.yaml` (and hand-rolled `generated/registry.ts`):

| Event | Current `direction` | Current `pool` | Target `tier` |
|---|---|---|---|
| `crm_sync_started` | change | events_change | **audit** |
| `crm_sync_completed` | change | events_change | **audit** |
| `crm_sync_failed` | change | events_change | **audit** |
| `crm_entity_persisted` | change | events_change | **audit** (re-evaluate during M2 — see §6) |

Plus the unregistered lifecycle types currently emitted raw:
`<entity>.created`, `<entity>.updated`, `<entity>.deleted`,
`<entity>.field_changed` for every synced entity. All audit-tier.

## 4. Migration steps

### M1 — Schema mirror (mirrors upstream AUDIT-1)

`src/shared/subsystems/events/domain-events.schema.ts`:

- Add `tier: text('tier').notNull().default('domain')`.
- Loosen `pool` and `direction` — already nullable in the Drizzle schema
  (line 52, 54), so just confirm.
- Add CHECK constraint via Drizzle `pgTable` callback:
  `tier IN ('domain','audit') AND ((tier='audit') = (pool IS NULL AND direction IS NULL))`.
- Add index `(tier, status, occurred_at)` for AUDIT-5's filtered viewer
  query — mirrors the existing `(pool, status, occurred_at)` precedent at
  line 70-71.
- Backfill: existing rows get `tier='domain'` via column default. No data
  migration.
- Memory backend (`event-bus.memory-backend.ts`): assert the same
  constraint at runtime in `publish()` so memory-mode tests fail the same
  way prod will.

**Critical co-requisite:** M3 (lifecycle stamping) MUST land in the same
PR as M1, otherwise the CHECK constraint will reject every
`opportunity.updated` insert at the DB layer. Sequencing in §5 reflects
this — M1 + M3 are atomic.

**Drizzle migration filename:** prefix with the upstream sequence so the
later upstream baseline regen produces a clean diff. Suggested:
`<timestamp>_audit_tier_column.sql`.

### M2 — Registry + YAML (mirrors upstream AUDIT-2)

`events/*.yaml`:

- Add `tier: audit` to all four `crm_sync_*` YAMLs.
- Remove `direction:` from each (audit events MUST omit direction per the
  upstream Zod contract).
- Pool was never in YAML — registry derives it. No change.

`src/shared/subsystems/events/generated/registry.ts` (hand-edit, banner
update):

- Widen `EventMetadata.direction` to `'inbound' | 'change' | 'outbound' | null`.
- Widen `EventMetadata.pool` similarly.
- Add `tier: 'domain' | 'audit'` (required field).
- Update the four entries: `tier: 'audit', pool: null, direction: null`,
  drop `aggregate` if it adds noise (keep — used by the bus to derive
  `aggregateType`).
- Replace the auto-generated banner with `HAND-EXTENDED GENERATED FILE`
  per project convention (CLAUDE.md). Add an entry to
  `docs/hand-extended-generated-files.md` flagging this as the audit-tier
  bridge to upstream AUDIT-2.

Add the lifecycle event types to the registry. Pattern:

```ts
'opportunity.updated': { type: 'opportunity.updated', tier: 'audit', pool: null, direction: null, aggregate: 'opportunity', version: 1, retry: { attempts: 0, backoff: 'linear' } },
```

Generate one entry per `(entity, action)` and per `(entity, field_changed)`
for every synced entity in `entities/*.yaml`. Driven by a small script
(`scripts/regen-lifecycle-event-registry.ts`) so the next entity addition
doesn't drift. Script committed; output committed.

### M3 — Bus stamping + lifecycle routing (mirrors upstream AUDIT-3 + D6)

`src/shared/subsystems/events/generated/bus.ts` (hand-edit, same banner
treatment as M2):

- Read `meta.tier` from registry. When `'audit'`:
  - Stamp `metadata.pool = null, metadata.direction = null, metadata.tier = 'audit'`.
  - Ignore caller `opts.metadata.pool` / `direction` overrides (debug-log
    the override; do not throw — matches upstream §AUDIT-3).
- When `'domain'` (or undefined → defaulted):
  - Existing path; additionally stamp `metadata.tier = 'domain'`.
- `version` and `tenantId` stamping unchanged.

`src/shared/subsystems/events/event-bus.drizzle-backend.ts:toInsertValues`
(line 74-93):

- Read `tier` from `metadata.tier`; default to `'domain'`.
- Write to the new `tier` column on insert.

`src/shared/base-classes/lifecycle-events.ts` — **D6 implementation**:

Two paths possible. Choose **(b)**:

  (a) Keep the raw-emit path; stamp `tier: 'audit', pool: null, direction: null`
      directly in `buildLifecycleEvent` / `buildChangeEvents`. Smallest
      diff, but locks in the `IEventBus.publish()` bypass and skips
      registry validation.
  (b) Route emission through `TypedEventBus` using the registry entries
      added in M2. `emitSafely` becomes thin sugar over
      `typedEventBus.publish('opportunity.updated', id, snapshot, opts)`.
      Requires `BaseService` constructor to accept `TypedEventBus`
      instead of (or in addition to) `IEventBus`.

(b) is the structurally correct version and matches upstream's
"all events go through the registry" stance. The cost is one constructor
signature change on `BaseService` + every concrete service that calls
`super(...)`. Codegen-emitted constructors regenerate cleanly; hand-extended
ones get a one-line edit.

### M4 — Bridge guard (mirrors upstream AUDIT-4)

`src/shared/subsystems/bridge/bridge-outbox-drain-hook.ts`:

- Top of `processEvent` (above L72 `lookupTriggers`): if
  `event.metadata?.tier === 'audit'`, return
  `{ delivered: 0, dedupSkips: 0, triggerCount: 0, auditBlocked: 1 }`.
- Add `private warnedAuditTypes = new Set<string>()` — per-`event.type`
  WARN dedup matching the existing `warnedNullDirection` pattern at L60.
- WARN message text — copy verbatim from upstream §AUDIT-4 so the
  eventual upstream cutover is text-identical:
  `Bridge guard blocked audit-tier event '<type>' (event.id=<id>). Registry says this event is not bridge-eligible; a bridge_trigger row exists out-of-band. Investigate registry/runtime drift.`

`src/shared/subsystems/bridge/bridge.protocol.ts`:

- Extend `BridgeOutboxDrainResult` with `auditBlocked: number`. Document
  on the type comment. `0` for non-audit; `1` when the guard fires.
  Default callers to `auditBlocked: 0` so existing callers don't break.

No `IObservability` read for audit-blocks in this epic. Per upstream
§AUDIT-4 footnote, the per-event return + WARN log are sufficient until a
real consumer asks. If we want a counter sooner, self-publish a
`bridge.audit_blocked` audit event — AUDIT-5 viewer surfaces it for free.

### M5 — Viewer (dealbrain-only; mirrors upstream AUDIT-5)

API — `src/shared/observability/events.controller.ts` +
`events.service.ts`:

- Accept `tier=domain|audit|all` query param. Default `domain`.
- Filter is `eq(domainEvents.tier, q.tier)` when not `all`.
- DTO `EventListQuery` adds `tier: z.enum(['domain','audit','all']).default('domain')`.
- DTO `EventView` adds `tier: z.enum(['domain','audit'])`.
- Service `select` includes `tier: domainEvents.tier`.
- Pagination `total` respects the filter.

UI — `frontend/src/features/jobs-events/EventsPage.tsx` +
`organisms/EventsTable.tsx`:

- Add a tier toggle in the page filters row. Pill control, two options:
  `Domain` (default) / `All`. URL-synced.
- Tier badge per row in the existing Pool column slot — when row is
  audit, render an `<Chip>` with muted tone instead of `<EmptyCell>`.
  Token: `--audit-ink` / `--audit-bg` (add to both theme files,
  `theme-chalky-primary.css` + `theme-chalkboard.css`).
- When `tier=all`, audit rows render with reduced opacity (e.g.
  `opacity: 0.6`) so domain rows visually dominate. Document the
  treatment in the design vocabulary `tokens.ts`.

## 5. Sequencing

```
M1 + M3 (atomic — schema + lifecycle stamping)   ← MUST ship together
        ↓
M2 (registry/YAML — flips crm_sync_* to audit)
        ↓
M4 (bridge guard)
        ↓
M5 (viewer filter + demotion)
        ↓
[upstream AUDIT-2/3 ships] → cutover (§7)
```

M1+M3 atomicity rationale: the CHECK constraint lands in M1; lifecycle
events fail it without M3. Splitting them creates an unshippable
intermediate state.

M2 can land before or with M1+M3 (registry edits don't change behavior
without bus support), but landing M2 first means the registry advertises
audit semantics that aren't yet enforced — confusing. Land M2 after M1+M3.

## 6. Re-evaluate `crm_entity_persisted`

`crm_entity_persisted` is the only one of the four where `tier: audit`
is debatable. Today it fires per scanned record regardless of whether
anything changed (the noise that motivated the upstream RFC). After
fingerprint-diff suppression lands (separate work — see memory:
`project_sync_emission_architecture.md`), this event becomes "a record
was actually persisted" — which a downstream consumer might legitimately
want to react to (e.g., refresh a cache, fan out a notification).

**Decision rule:** if any in-tree consumer subscribes to it via the
bridge (search `triggers: [crm_entity_persisted]` in entities/jobs YAMLs),
keep it `tier: domain`. If nothing binds, it's audit. Today: nothing
binds — make it audit. Revisit when fingerprint-diff suppression lands.

## 7. Cutover when upstream ships

When `codegen-patterns` AUDIT-2/3 are released:

1. Bump the `@pattern-stack/codegen` version, regen
   `generated/registry.ts` and `generated/bus.ts`.
2. Diff the regenerated files against the hand-rolled versions. Expected:
   shape-identical. Investigate any drift (most likely: WARN log text,
   debug-log wording for caller overrides — both copied verbatim from
   upstream in M3 / M4 to minimize this).
3. Drop the `HAND-EXTENDED GENERATED FILE` banners; remove the entries
   from `docs/hand-extended-generated-files.md`.
4. Run `just test-baseline` (or dealbrain equivalent) — green = clean
   cutover.
5. Delete `scripts/regen-lifecycle-event-registry.ts` if upstream
   AUDIT-2 generator handles lifecycle entries automatically (likely
   yes — entity YAMLs declaring `synced` family already imply lifecycle
   events; the generator just needs to emit registry entries for them).

## 8. Risks

- **Stamping divergence with upstream Zod schema (highest risk).** The
  upstream `metadata.tier` shape locks during the AUDIT-1 PR landing.
  Re-read it before merging M3 here; if it changed, fix M3 to match. The
  cost of divergence is a silent migration that breaks every audit row
  in flight at cutover.
- **Lifecycle event volume.** Routing every `*.field_changed` through
  `TypedEventBus` + the outbox is one INSERT per field change inside the
  service transaction. Synced base service already does this via
  `emitSafely` — net change is zero rows, just routed differently.
  Verify with a smoke test against the seed HubSpot portal.
- **`BaseService` constructor signature change (path b in M3).** Touches
  every concrete service. Codegen-emitted services regenerate; verify
  none of the hand-extended ones (`docs/hand-extended-generated-files.md`)
  get clobbered. Pre-flight: snapshot diff before/after.
- **CHECK constraint as deployment gate.** A pre-existing
  `pool='events_change'` row inserted between deploy of M1 and the
  M3 lifecycle stamping commit (if accidentally split) would fail the
  constraint. M1+M3 atomicity prevents this in our deploys; flag it for
  reviewers.

## 9. References

- Upstream epic: `pattern-stack/codegen-patterns#242`
- Upstream design PR: `pattern-stack/codegen-patterns#219` (merged)
- Upstream consumer-coord note: `ai-docs/specs/issue-242/plan.md` §1
  (the byte-for-byte stamping clause)
- Local lifecycle emit path: `src/shared/base-classes/lifecycle-events.ts`,
  `src/shared/base-classes/base-service.ts:123,150,189`
- Local registry today: `src/shared/subsystems/events/generated/registry.ts`
- Local bus today: `src/shared/subsystems/events/generated/bus.ts`
- Local bridge guard surface: `src/shared/subsystems/bridge/bridge-outbox-drain-hook.ts:72`
- Memory: `project_sync_emission_architecture.md` (fingerprint-diff
  suppression — informs §6)
