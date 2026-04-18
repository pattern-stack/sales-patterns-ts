# ADR-13 & ADR-14 — EAV Dual-Write + App-Defined Patterns

**Date:** 2026-04-18
**Status:** Draft
**Supplements:** [CRM Sync Engine Overhaul](2026-04-16-crm-sync-engine-overhaul.md)

---

These two ADRs extend the CRM sync spec's inline ADR list (ADR-1 through ADR-12). They lock in two decisions that came out of the base-class hand-write work queued in `docs/HANDOFF.md`:

- **ADR-13** — where EAV dual-write lives inside the domain layer.
- **ADR-14** — why the hand-written base classes are a *codegen-patterns* extension-point question, not a "ship another family" question.

Both match the format of the ADRs in the CRM sync spec: Decision, Reasoning, (optional) sales-methodology grounding, Could revisit when.

---

### ADR-13 (revised 2026-04-18): EAV Dual-Write Lives in Use Cases

**Decision:** EAV dual-write (write entity columns AND `field_values` in one transaction, merge on read) is orchestrated by **use cases** composing the entity service and `FieldValueService`. It is NOT on the repository and NOT on a service-layer mixin.

**Reasoning:** `field_values` is a separate domain (its own module, its own service, its own aggregate). Per codegen-patterns ADR-003 and ADR-004:
- Services may read any repository but may **not** write outside their own domain.
- Cross-domain writes must happen in a use case that composes multiple services.

An earlier draft of this ADR placed dual-write on the base repository; another earlier draft placed it on a `CrmEntityService<T>` base that injected `EavFieldService`. Both violate the rule — the repo version by reaching into another table the concrete repo doesn't own, the service version by writing via a sibling service. The only layer authorized to coordinate writes across `opportunities` and `field_values` is a use case.

**Shape — writes (use case coordinates):**

```typescript
@Injectable()
export class CreateOpportunityUseCase {
  constructor(
    private readonly opportunities: OpportunityService,
    private readonly fields: FieldValueService,
    @Inject(DRIZZLE_DB) private readonly db: DrizzleDB,
  ) {}

  async execute(dto: CreateOpportunityDto & { fields?: Record<string, unknown> }) {
    return this.db.transaction(async (tx) => {
      const { fields, ...core } = dto;
      const opp = await this.opportunities.create(core, tx);
      if (fields) await this.fields.upsertValues(toEavRows(opp.id, 'opportunity', fields), tx);
      return opp;
    });
  }
}
```

Atomicity comes from the shared `tx`. Each service still only writes its own domain. The use case is the cross-domain write coordinator.

**Shape — reads (service composes; TWO methods, not one with a flag):**

Cross-domain **reads** are explicitly allowed at the service layer (codegen-patterns ADR-004). Merged reads live on the service as a paired method, preserving clean return types and autocomplete without conditional type gymnastics.

```typescript
@Injectable()
export class OpportunityService extends SyncedEntityService<OpportunityRepository, Opportunity> {
  constructor(
    repo: OpportunityRepository,
    private readonly fieldValueRepo: FieldValueRepository,   // cross-domain READ repo — allowed
  ) { super(repo); }

  // Plain read — no EAV touch. Default for backend / sync / analytics.
  async findById(id: string): Promise<Opportunity | null> {
    return this.repository.findById(id);
  }

  // Merged read — opt-in for frontend detail views, LLM context, exports.
  async findByIdWithFields(id: string): Promise<(Opportunity & { fields: Record<string, unknown> }) | null> {
    const entity = await this.repository.findById(id);
    if (!entity) return null;
    const rows = await this.fieldValueRepo.findByEntityIdAndType(id, 'opportunity');
    return { ...entity, fields: mergeEavRows(rows) };
  }

  // list / listWithFields mirror the same pattern.
}
```

Use cases mirror the services 1:1 — `FindOpportunityUseCase` calls `findById`, `FindOpportunityWithFieldsUseCase` calls `findByIdWithFields`. Return types stay concrete; IDE autocomplete is trivial; codegen emits both pairs when `eav: true`.

**Where each operation lives:**

| Operation | Layer | Reason |
|---|---|---|
| EAV write (create/update with `fields`) | Use case composes entity service + `FieldValueService` in one `tx` | Cross-domain write — must be use case |
| EAV merge on read | Service reads `FieldValueRepository` directly, merges | Cross-domain read — allowed at service |
| EAV-only reads (field history) | `FieldValueService` | Own-domain read |
| Repos | Single table, always | Aggregate boundary |

**Codegen support:** Entity YAML declares `eav: true`. Codegen emits:
- `findByIdWithFields` / `listWithFields` methods on the service (and the `FieldValueRepository` injection).
- `FindXWithFieldsUseCase` / `ListXWithFieldsUseCase` alongside the plain read use cases.
- `CreateXUseCase` / `UpdateXUseCase` in the compound flavor (composing both services, transactional, splitting `{ fields, ...core }`).

Without `eav: true`: plain reads, plain one-liner write use cases. Pairs with upstream codegen-patterns PR #52 (`generate.writes` flag).

**Alternatives considered and rejected:**
- *Repository-level dual-write.* Violates aggregate boundaries — `OpportunityRepository` would write to `field_values`, a table it doesn't own. Also couples infrastructure metadata across domains.
- *Service-level dual-write (`CrmEntityService<T>` injects `EavFieldService`).* Violates ADR-004 — services cannot write cross-domain, even via another service. Pushes workflow responsibility into the aggregate layer.

**Could revisit when:** EAV evolves into dimension sets (see `specs/2026-04-16-eav-dimension-sets.md`). Each dimension table is its own service; the use case's `compose:` list just widens. The pattern stays identical.

---

### ADR-14: App-Defined Patterns as a Codegen Extension Point

**Decision:** The hand-written `CrmEntityRepository<T>` + `CrmEntityService<T>` are a symptom of a missing codegen-patterns primitive, not a prompt to ship another built-in family. The upstream fix is **App-Defined Patterns** — composable, consumer-extensible semantic archetypes — per `@pattern-stack/codegen` RFC `docs/RFC-app-defined-patterns.md` (pushed to main 2026-04-18).

**Reasoning:** Codegen-patterns today has two extension units: families (library-owned, closed set, method-carrying base classes) and behaviors (column-adders + hooks). Neither supports the consumer's natural unit of abstraction — a domain archetype like `CrmEntity` that bundles columns + methods + transactional upsert logic + per-use declarative config.

Shipping a `synced_crm` family solves dealbrain's immediate problem but entrenches the real one: every new app's domain abstraction requires a codegen-patterns PR. Consumers can't define their own families and shouldn't need to. The right answer is making Patterns a primitive that consumers own. Pattern Stack Python already proves the model works — `ActorPattern`, `EventPattern`, `CatalogPattern`, `RelationalPattern` are composable and app-extensible, and consumers compose them via normal inheritance.

**Short-term tactical plan:** Keep hand-writing `CrmEntityRepository<T>` + `CrmEntityService<T>` to unblock Stack 1 of the CRM sync spec. BUT colocate them under `src/patterns/crm-entity/` rather than `src/shared/base-classes/`, and frame them explicitly as "the first app Pattern." When the upstream primitive lands, migration is mechanical: wrap the existing classes in `definePattern()`, update the entity YAML to `pattern: CrmEntity`, regenerate.

**Upstream reference:** `@pattern-stack/codegen` RFC `docs/RFC-app-defined-patterns.md`. Dealbrain-v2's CRM stack is the RFC's trigger case and first consumer demo (see RFC "Phase 2 — First consumer").

**Could revisit when:** The upstream Pattern primitive lands (at which point this ADR closes in favor of consuming the primitive), or when we find a domain abstraction that genuinely doesn't fit the Pattern shape and needs a different extension-point design.
