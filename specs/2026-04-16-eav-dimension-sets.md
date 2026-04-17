# EAV Evolution: Flat Fields → Dimension Sets

**Date:** 2026-04-16
**Status:** Exploration — needs jam session
**Author:** Doug + Claude
**Depends on:** [CRM Sync Engine Overhaul](2026-04-16-crm-sync-engine-overhaul.md) (composes with it, doesn't block it)

---

## The Problem

Today's EAV is a flat bag: `{ StageName: 'Negotiation', Amount: 50000, Champion__c: 'Jane', NextStep: 'Security review', ... }`. No grouping. No structure. No temporal tracking.

The `fieldKind` system adds semantic meaning (this field is `next_steps`, this one is `champion`), but it's metadata on the definition — not structure on the values. The frontend and AI pipeline treat all fields the same: a list of key-value pairs.

This limits us:
- **No grouped rendering** — can't show "MEDDPICC Qualification" as a panel vs "Deal Timeline" as another
- **No temporal fields on relationships** — can't track "was Champion from Jan-Mar, went passive in April" (the Jolt Effect's key indecision signal)
- **No dimension reuse** — "address" fields are copy-pasted across Person and Organization instead of defined once
- **No cardinality constraints** — can't enforce "one qualification set per opportunity" vs "many addresses per contact"

---

## The Idea: Dimension Sets

A dimension set is a **reusable, named group of fields** that attaches to one or more entities via junction tables. It adds structure, temporality, and reuse to what's currently flat EAV.

### When Do You Need Two Tables vs One?

| Scenario | Tables | Why |
|----------|--------|-----|
| `cardinality: one` + single entity | **One table** with FK directly | No junction needed — just `opportunity_qualifications(opportunity_id UNIQUE, ...)` |
| `cardinality: many` + single entity | **One table** with non-unique FK | Still no junction — just `opportunity_notes(opportunity_id, ...)` |
| Any cardinality + **multiple entities** | **Dimension table + per-entity junctions** | The dimension is entity-agnostic; junctions make it entity-specific |
| Association carries **user-driven metadata** | **Junction table** | The relationship itself has meaning (role, isPrimary, entered_at) |

The two-table split only earns its keep when the same dimension attaches to more than one entity type, OR when the association itself carries user-configured options.

### Example: Deal Qualification (MEDDPICC) — Single Table

```yaml
dimension_set:
  name: deal_qualification
  applies_to: [opportunity]       # single entity
  cardinality: one                # one per opportunity
  fields:
    champion:
      type: reference
      target: contact
    economic_buyer:
      type: reference
      target: contact
    decision_criteria:
      type: longtext
    decision_process:
      type: longtext
    identified_pain:
      type: longtext
    metrics:
      type: longtext
    competition:
      type: longtext
    paper_process:
      type: longtext
```

**Generated: ONE table, no junction needed.**
- `opportunity_qualifications(id, opportunity_id UNIQUE, champion, economic_buyer, decision_criteria, ...)`
- Repository methods: `getQualification(opportunityId)`, `upsertQualification(opportunityId, fields)`
- Service methods exposed on `OpportunityService`

### Example: Contact Engagement (on the junction, temporal)

```yaml
dimension_set:
  name: contact_engagement
  applies_to: [opportunity_contact]   # attaches to the JUNCTION, not the contact
  cardinality: one
  temporal: true                       # adds valid_from/valid_to
  fields:
    role:
      type: enum
      choices: [champion, blocker, decision_maker, influencer, evaluator, coach]
    engagement_level:
      type: enum
      choices: [active, passive, ghosting, unknown]
    sentiment:
      type: enum
      choices: [supportive, neutral, resistant, unknown]
```

**Generated:**
- `contact_engagement` table
- `opportunity_contact_engagements` junction (links opportunity_contact → engagement)
- `valid_from` / `valid_to` columns (temporal)
- Allows tracking: "Jane was Champion (active, supportive) from Jan 1 - Mar 15, then became (passive, neutral) from Mar 16 - present"
- This IS the Jolt Effect signal — engagement drop over time, tracked automatically

### Example: Pipeline Stages — Junction With User-Driven Options + Order

Stages are the canonical example of a junction that earns its own table. The association carries meaningful metadata: `canonical_state` mapping, `display_order`, `is_closed`, `is_won`. And order matters — the pipeline is a funnel.

```yaml
# Reference entity (not a dimension — it's org-configured data)
reference_entity:
  name: pipeline
  fields:
    name: { type: string, required: true }
    external_id: { type: string }
    is_default: { type: boolean }
    display_order: { type: integer }

reference_entity:
  name: stage
  parent: pipeline
  fields:
    name: { type: string, required: true }
    external_id: { type: string }
    canonical_state: { type: enum, choices: [qualifying, developing, proposing, negotiating, closed_won, closed_lost] }
    display_order: { type: integer, required: true }  # ORDER MATTERS
    is_closed: { type: boolean }
    is_won: { type: boolean }
    probability: { type: number }
```

**The junction tracks when an opportunity was in each stage (temporal):**

```yaml
junctions:
  stage_history:
    source: opportunity
    target: stage
    table: opportunity_stage_history
    temporal: true          # adds entered_at / exited_at
```

**Generated:**
- `pipelines` table (org-level reference data)
- `stages` table (pipeline children, ordered)
- `opportunity_stage_history` junction (temporal: entered_at, exited_at where null = current)

**Canonical state mapping:** Their 10 stages collapse into our 6 canonical states. Many-to-one. We preserve both — their exact stage name (displayed in UI) and our canonical state (used for analytics, AI, cross-CRM comparison). Stage regression (order goes backward) is a Jolt Effect indecision signal.

### Example: Address (reusable across entities)

```yaml
dimension_set:
  name: address
  applies_to: [contact, account]
  cardinality: many                    # many addresses per entity
  fields:
    street: { type: string, required: true }
    city: { type: string, required: true }
    state: { type: string }
    postal_code: { type: string }
    country: { type: string }
  junction_fields:
    is_primary: { type: boolean, default: false }
    address_type: { type: enum, choices: [home, work, billing, shipping] }
```

**Generated:**
- `addresses` table (one table, reused)
- `contact_addresses` junction
- `account_addresses` junction
- Each junction has its own `is_primary` and `address_type`
- Cardinality `many` = no unique constraint on FK

### Example: Deal Timeline

```yaml
dimension_set:
  name: deal_timeline
  applies_to: [opportunity]
  cardinality: one
  fields:
    close_date: { type: date }
    next_steps: { type: longtext }
    timeline: { type: longtext }
    forecast_category: { type: enum, choices: [pipeline, best_case, commit, closed] }
    loss_reason: { type: longtext }
```

---

## How This Relates to EAV

Dimension sets don't REPLACE EAV. They **structure the most important field groups** while EAV continues to handle the long tail of custom fields.

| Field Category | Storage | Example |
|---------------|---------|---------|
| Entity core columns | Entity table | `opportunity.name`, `contact.email` |
| Structured field groups | Dimension set tables | MEDDPICC qualification, contact engagement |
| Custom/dynamic fields | EAV (FieldDefinition + FieldValue) | `Custom_Field__c`, org-specific fields |

The adapter contract doesn't change — it always produces `fields: Record<string, unknown>`. The service layer routes fields to the right storage:
1. Core fields → entity table columns
2. Dimension set fields → dimension table (if a matching dimension exists for this field kind)
3. Everything else → EAV

This routing could be based on the existing `fieldKind` classification: if a field's `fieldKind` is `champion` and there's a `deal_qualification` dimension set that includes a `champion` field, route it there. Otherwise, fall through to EAV.

---

## How This Relates to Codegen

The codegen-patterns system already has junction and dimension set concepts drafted. This evolution formalizes them:

### Junction Block (already drafted)

```yaml
junctions:
  contacts:
    target: contact
    table: opportunity_contacts
    fields:
      role: { type: enum, choices: [champion, blocker, decision_maker, influencer] }
      is_primary: { type: boolean, default: false }
    temporal: true
```

Generates: junction table, entity type, repo methods, service methods, use case methods (`addContact`, `removeContact`, `updateRole`).

### Dimension Block (new)

```yaml
dimensions:
  deal_qualification:
    cardinality: one
    fields:
      champion: { type: reference, target: contact }
      economic_buyer: { type: reference, target: contact }
      decision_criteria: { type: longtext }
      ...
```

Generates: dimension table, per-entity junction tables, repository with lazy-load, service methods, frontend collection.

---

## Temporal Relationships

The `temporal: true` flag on junctions and dimensions adds `valid_from` / `valid_to` columns. This enables:

- **"Was champion but no longer"** — Contact had role=champion from Jan-Mar, then role changed to passive
- **"Used to work at Company X"** — Contact's account association has temporal bounds
- **Deal stage history** — What stage was the deal in on March 1st? (for forecasting analysis)
- **Engagement pattern analysis** — AI can detect engagement drops over time (Jolt Effect core signal)

The temporal pattern cross-cuts both junctions and dimensions. It's not a separate feature — it's a modifier on the relationship.

---

## Sales Methodology Alignment

The dimension sets map directly to sales qualification frameworks:

| Dimension Set | Methodology | Entities | Key Jolt/Challenger Insight |
|---|---|---|---|
| `deal_qualification` | MEDDPICC | opportunity | Champion and Economic Buyer identification |
| `contact_engagement` | Jolt Effect | opportunity_contact (junction) | Engagement drop = indecision signal |
| `deal_timeline` | BANT / general | opportunity | Close date slips = #1 indecision indicator |
| `competitive_landscape` | Challenger Sale | opportunity | Taking control requires knowing alternatives |
| `stakeholder_map` | Challenger Sale | opportunity (via contact roles) | Who to teach, tailor, take control with |

The dimension set approach lets orgs adopt the frameworks that match their sales process. MEDDPICC shops get the qualification dimension. Challenger shops get the stakeholder mapping dimension. The AI pipeline targets fields within active dimensions for extraction and suggestion.

---

## Open Questions

1. **Migration path from flat EAV?** Do we migrate existing FieldDefinitions that match a dimension into the dimension table? Or dual-write to both (EAV for backward compat, dimension for structured access)?

2. **Frontend impact?** The frontend currently reads all field data from `field_values` via Electric SQL. Dimension sets would be separate tables with separate collections. Do we:
   - Denormalize dimensions back into field_values for frontend compat?
   - Add new Electric SQL collections per dimension?
   - Build a unified query layer that merges both?

3. **Codegen readiness?** The codegen junction/dimension blocks are drafted but not implemented. Should this spec wait for codegen to be proven, or should we hand-build the first dimension set (deal_qualification) as the reference implementation?

4. **Dimension discovery at onboarding?** When connecting a CRM, we auto-detect which fields map to which dimension. If an org has MEDDPICC fields configured in SFDC, we map them to the `deal_qualification` dimension. If they don't, the dimension exists but is empty. How prescriptive should the onboarding wizard be?

5. **Interaction with `fieldKind`?** The existing `fieldKind` system classifies fields by semantic type (next_steps, champion, etc.). Dimensions group fields by concern (qualification, timeline, engagement). These are complementary — `fieldKind` tells us WHAT a field means, dimension sets tell us WHERE it belongs. Should `fieldKind` drive dimension routing?

---

## Not In Scope (for this spec)

- Actual codegen implementation (separate workstream)
- Frontend dimension rendering (separate spec after data model is proven)
- AI pipeline changes (the pipeline already works with field kinds; dimension routing is additive)
- The CRM sync adapter contract does NOT change — adapters produce `fields: Record<string, unknown>` regardless of how we store them

---

## Next Steps

This spec is a starting point for discussion. The CRM sync engine should be built FIRST with flat `fields` bag (compatible with current EAV). Dimension sets evolve the storage layer independently — the adapter contract and service interface don't change, so there's no sequencing dependency.

Suggested approach:
1. Build CRM sync engine with current EAV (Stacks 1-2 of CRM plan)
2. Hand-build one dimension set (`deal_qualification`) as reference implementation
3. Validate the pattern works end-to-end (backend, frontend, AI pipeline)
4. Codegen the dimension/junction blocks for future dimensions
5. Gradually migrate high-value field groups from flat EAV → structured dimensions
