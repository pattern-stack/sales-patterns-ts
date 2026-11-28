# Post-Epic Roadmap — CRM absorption + codegen evolution

**Date:** 2026-04-19
**Status:** Planning — supersedes individual follow-up tasks, orients the next 6-9 weeks of upstream + consumer work
**Author:** Doug + Claude
**Depends on:** [CRM Sync Engine Overhaul](2026-04-16-crm-sync-engine-overhaul.md), [ADR-13 & ADR-14](2026-04-18-adr-13-14-eav-and-patterns.md)

---

## Context

The CRM Sync Engine epic shipped 2026-04-18 → 2026-04-19. Stack B delivered the sync engine; Stack D delivered OAuth + encrypted credential storage. Upstream codegen-patterns gained PRs #52/#53/#54/#55 covering write templates, EAV paired reads, declarative filters, runtime Zod validation, and slim consumer contract via init scaffolds.

This doc captures the next horizon of work: **absorbing domain-specific code from sales-patterns into reusable codegen-patterns primitives**, so future integrations (HubSpot, Gong, etc.) and future apps start from a richer baseline.

Six epics are planned. This doc orders them, documents dependencies, and highlights the critical-path bottleneck (App-defined Patterns primitive, per ADR-14 + upstream RFC).

---

## The absorption plan

A parallel-agent review proposed six consolidation targets. With scoping adjustments, the plan is:

| # | Target | Consumer-LOC saved | Difficulty | Critical path? |
|---|---|---|---|---|
| 1 | Canonical models generated from YAML | ~120 | Low | No |
| 2 | Field mappers declarative in YAML | ~800/provider | Medium | No |
| 3 | CrmSync as an app-defined Pattern | ~600-800 | High (needs primitive) | **Yes** — blocks by primitive |
| 4 | Sync infrastructure as a subsystem (`connectors`) | 3 stubs retired | Low-Medium | No |
| 5 | OAuth2 base strategy + shared state store | ~500 | Medium | Depends on #4 |
| 6 | Adapter template family | TBD | Medium | Reassess post-#2 |

**See:** the session transcript + ChatGPT-agent conversation for the original six proposals. This doc resequences + rescopes.

---

## Epic rollout (Stacks E → K)

### Stack E — `connectors` subsystem

**Scope:** lift cursor + fingerprint + run-recorder state into a codegen-shipped subsystem following Protocol → Backend → Factory.

**Branches:**
- E1 — upstream subsystem definition (protocols, 3 backends: in-memory, drizzle, redis)
- E2 — upstream tests + docs + skill updates + ADR for the rename (sync → connectors)
- E3 — consumer migration: replace `StubSyncSubscriptionStore`, `StubLoopbackFingerprintStore`
- E4 — OAuth state → `cache` subsystem (Redis-backed in prod)
- E5 — closeout, migration guide, stub cleanup

**Estimate:** ~1 week focused.
**Owners:** coord-C (E1+E2 upstream), coord-B (E3+E4+E5 consumer).

**Rename rationale:** "sync" is overloaded by Electric SQL's client-state-streaming terminology. "connectors" is industry-standard (Airbyte, Zapier) for "external system integration infrastructure." Clean separation.

### Stack F — Field mappers declarative

**Scope:** extend entity YAML schema so per-field provider mapping is declared, not hand-written. Eliminates 90% of adapter mapping code; HubSpot becomes a config-diff.

**YAML extension:**
```yaml
fields:
  stage_name:
    providers:
      salesforce: { field: "StageName" }
      hubspot:    { field: "dealstage", transform: "stage-from-hubspot" }
```

**Deliverables:**
- YAML schema extension + validation
- Template emits `toSalesforce()` / `fromSalesforce()` translator from the declaration
- SOQL field-set generation from the same declaration (secondary output)
- Transform registry via init-scaffold (`@shared/crm/transforms`)
- Asymmetric transforms (`transform: { to: ..., from: ... }`) for non-invertible cases
- Consumer migration: delete `salesforce-mapper.ts` + `salesforce-field-sets.ts`

**Estimate:** ~1.5 weeks.
**Parallel with:** Stack G.
**Depends on:** Stack E completed (not strictly, but cleaner if connectors subsystem is stable).

### Stack G — OAuth2 base strategy

**Scope:** extract `OAuth2AuthStrategy` as a reusable base, with provider config files for SFDC, HubSpot. Reduces `SalesforceAuthStrategy` from ~600 LOC to ~50.

**Shape:**
```yaml
# Per-provider in patterns.yaml or similar
crm_providers:
  salesforce:
    oauth_flow: refresh_token
    auth_domain: login.salesforce.com
    token_endpoint: /services/oauth2/token
    userinfo_endpoint: /services/oauth2/userinfo
    external_id_path: organization_id
    token_rotation: access_only
```

**Blockers to scope carefully:**
- API key (non-OAuth) auth — not everything is OAuth2
- Username-password grants (SFDC system integrations)
- PKCE requirement differences
- Token rotation policies

**Estimate:** ~1 week.
**Parallel with:** Stack F.
**Depends on:** Stack E (state store via `connectors` or `cache`).

### Stack H — App-defined Patterns RFC

**Scope:** design-only. Lock the `definePattern()` primitive contract, YAML surface, composition semantics. No code.

**Input:** existing draft at `/Users/dug/Projects/codegen-patterns/docs/RFC-app-defined-patterns.md` (2026-04-18, well-developed).

**Six open questions in the RFC — pre-resolved positions (to bring to Stack H for final lock-in):**

1. **Pattern discovery: scan `src/patterns/*.pattern.ts`** — zero-config, matches the existing convention for `entities/` and `relationships/`. Manifest is redundant.

2. **Config surface: YAML + TS (hybrid) — Zod schema as the contract, YAML as the input, generated `.config.ts` as the output.**
   - Pattern author writes a Zod schema on `definePattern({ config: z.object({...}) })`. That schema is BOTH the design-time type (via `z.infer`) AND the runtime validator.
   - Entity YAML provides values in `config: { PatternName: { ... } }` blocks.
   - Codegen validates YAML against the Zod schema at generation time (errors are clear and locational), then emits `src/modules/<entity>/<entity>.config.ts` with `as const satisfies z.infer<typeof Pattern.config>` — a typed literal the rest of the codebase imports.
   - Pattern base classes read config as `protected config!: z.infer<typeof Pattern.config>`; generated concrete classes inject the typed constant via `protected override config = OpportunityEventConfig`.
   - This is the honest TS port of Pattern Stack Python's `class Config:` inner-class idiom (Pydantic → Zod). Python does one class that serves as design-time type + runtime validator; Zod does the same in TS. One definition, both jobs.
   - **Why not YAML-only:** loses static type safety; hand-written use cases can't `import` config with autocomplete; typos compile. **Why not TS-only:** loses declarative author surface; entities feel anemic; not agent-friendly.
   - **Composition:** patterns each get their own config slot (`config: { CrmEntity: {...}, Event: {...} }`) — no key collisions. Generated repo has each injected as a separate protected property (`crmEntityConfig`, `eventConfig`).

3. **Ownership:** make `definePattern()` explicit with optional keys — `definePattern({ entity?, repository?, service?, behaviors? })`. Omitting a key means that layer is untouched. EventPattern owns repo+service but not entity (it adds a column to whatever entity uses it). CrmEntityPattern owns repo+service+module. Hypothetical AuditablePattern owns service only.

4. **Generated-vs-hand-written boundary:** generated repo declares entity-specific metadata (conflict target, column refs); Pattern base uses it generically via `this.conflictTarget`, `this.columnRefs`. Pattern is pure TS inheritance; concrete generated class is config injection.

5. **Backward-compat for `family:`:** soft alias for two minor versions (v0.3, v0.4), deprecation warning on first resolved, removal in v0.5. `family: synced` resolves to `pattern: Synced` under the hood.

6. **Pattern Stack parity:** subset first. Port `BasePattern`, `SyncedPattern`, `EventPattern` in the initial library. Hold `change_tracking`, `reference_numbers via DB sequence`, and the more esoteric Python semantics until a second consumer needs them.

**Four additional refinements surfaced in review:**

- **`extends:` directive:** `extends: [SyncedPattern]` in TS (Pattern object ref), `extends: [Synced]` in YAML (string resolves to registered Pattern name).
- **Inherited-pattern config scoping:** flatten via MRO (Python-compatible). When `CrmEntity extends Synced`, `config.CrmEntity` contains the merged CrmEntity+Synced shape; `config.Synced` is NOT a separate slot.
- **Transactional method composition:** when multiple patterns each wrap `create`/`syncUpsert`, use an explicit `@beforeWrite` / `@afterWrite` hook API or decorator-based compose. Python's `super()` chain doesn't port cleanly to TS mixin — hooks are the TS-idiomatic replacement.
- **Tooling from v0:** `codegen pattern list`, `codegen pattern suggest <yaml>`, `codegen pattern validate` ship with the primitive, not in a later phase. Pull forward from RFC's Phase 3.

**Dogfood coverage revision:** Phase 1 should port **two** library patterns (`SyncedPattern` + `EavPattern`), not one. Proves composition in Phase 1. Phase 2 then consumes them via `patterns: [CrmEntity, Eav]` on sales-patterns' entities.

**Deliverables:** RFC v2 with the above positions codified + any pushback resolved; primitive interface frozen; migration path locked. Open as a PR on codegen-patterns for review.

**Estimate:** ~1 week.
**Parallel with:** Stacks F + G.
**Depends on:** nothing (design work).

### Stack I — App-defined Patterns primitive implementation

**Scope:** implement what Stack H decided.

**Deliverables:**
- `definePattern()` API
- Pattern registry + YAML loader
- Composition resolver for multi-pattern entities
- Template integration (`pattern:` / `patterns:` YAML directives emit correct inheritance)
- Backward-compat `family:` alias
- `SyncedPattern` as the first library-shipped pattern (proves the primitive)

**Tests:** exhaustive — this IS the new primitive. Pattern composition, config validation, YAML-schema integration, codegen emission.

**Estimate:** ~2-3 weeks.
**Critical path.** Blocks Stack J.
**Depends on:** Stack H signed off.

### Stack J — CrmSync + Eav patterns (co-dogfooded)

**Scope:** use the new primitive to define two app-level patterns and migrate sales-patterns to them.

**CrmSync pattern:**
- Absorbs: graph registration, port binding, cursor + fingerprint wiring (via connectors subsystem), syncUpsert flow, association post-pass
- Consumer change: add `patterns: [CrmSync]` to opportunity/account/contact YAMLs, delete `src/modules/crm/graph/`, `src/modules/crm/wiring/*-sync-ports.ts`
- Absorbs ~600-800 LOC from consumer

**Eav pattern:**
- Absorbs: `eav: true` + `eav_value_table: true` YAML flags from PR #53/#55 → composable pattern
- Consumer change: `patterns: [Eav]` replaces `eav: true` flag
- Less LOC saved (flags already work), but validates composition — `patterns: [CrmSync, Eav]` on opportunity is the test
- File sales-patterns entities for migration

**Estimate:** ~1.5 weeks (pattern design + consumer migration + regression).
**Depends on:** Stack I primitive landed, Stack F field mappers landed (CrmSync pattern consumes field mapping declarations).

### Stack K — canonical models + package split

**Scope:** the small cleanup items.

**Canonical models generator:**
- `canonical: true` YAML flag emits `CanonicalOpportunity` type + `toCanonical()`/`fromCanonical()` translator skeletons
- ~0.5 weeks

**Package split:**
- `@pattern-stack/codegen` (generic: templates, primitives, subsystems)
- `@pattern-stack/crm-patterns` (CrmSync pattern, OAuth2 base, CanonicalCrmRecord types)
- `@pattern-stack/salesforce-adapter` (SFDC clients, SOQL builder, provider config)
- HubSpot, Gong, etc. slot in as parallel packages
- ~1 week

**Estimate:** ~1.5 weeks combined.
**Depends on:** Stack I + J complete (don't split until feature work settles).

### Stack #6 reassessment — adapter template family

**Proposal:** generate repetitive adapter shell per entity.

**Verdict:** reassess after Stack F lands. Field mappers declarative + CrmSync pattern likely reduce adapter to a ~150-line composition layer. Templating 150 lines is premature.

---

## Dependency graph

```
Stack E (connectors subsystem)
  ├─► Stack G (OAuth2 base) ────────────┐
  └─► Stack F (field mappers) ──────────┤
                                        │
                                        ▼
Stack H (Patterns RFC) ─► Stack I (Patterns primitive) ─► Stack J (CrmSync + Eav patterns)
                                                              │
                                                              ▼
                                                       Stack K (canonical + package split)
```

**Critical path:** E → F → I → J (~7 weeks of sequenced work). H can parallel E+F+G.

---

## Estimated effort (cumulative)

| Week | Stacks active | Milestone |
|------|---------------|-----------|
| 1 | E | Connectors subsystem, 3 stubs retired |
| 2-2.5 | F + G (parallel) + H (design) | Field mappers, OAuth base, RFC v2 |
| 3 | H closeout | RFC locked, primitive shape frozen |
| 4-6 | I | Patterns primitive ships upstream |
| 7-8 | J | CrmSync + Eav patterns live in sales-patterns |
| 9 | K | Canonical generator + package split |

**Total:** ~8-9 weeks to land everything. Each stack delivers real value in isolation; no big-bang.

---

## Current state snapshot (as of 2026-04-19 end of day)

**In-flight:**
- Stack E scoping — E1 task filed (#30), rest pending
- Live consumer testing of Stack B + D in the app by a parallel agent (may surface shape changes before E1 ships upstream)

**Pivot consideration:** the parallel agent's testing may reveal connectors-subsystem interface issues worth incorporating before we ship E1 upstream. Decision is to start with Stack H (Patterns RFC design, pure thinking work, no code at risk) in parallel so we're productive while E's shape stabilizes.

**Next action (per user 2026-04-19 end-of-day):** review existing Patterns RFC, reach alignment on direction, resolve open questions, then commit build order.

---

## References

- [CRM Sync Engine Overhaul](2026-04-16-crm-sync-engine-overhaul.md) — primary architecture doc
- [ADR-13 & ADR-14 — EAV + Patterns](2026-04-18-adr-13-14-eav-and-patterns.md)
- [EAV → Dimension Sets](2026-04-16-eav-dimension-sets.md)
- `/Users/dug/Projects/codegen-patterns/docs/RFC-app-defined-patterns.md` — upstream RFC draft
- `docs/post-crm-sync-followups.md` — per-item follow-up tracking
