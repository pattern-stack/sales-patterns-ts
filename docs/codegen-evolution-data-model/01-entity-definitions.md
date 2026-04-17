# Entity Definitions

> **Status:** Living Document
> **Owner:** Data Architecture
> **Last Updated:** 2025-01-27

---

## Design Principle

Core entities contain **identity and essential operational fields**. Extended attributes attach via:
- **Dimension sets** → Optional/rich attributes (addresses, firmographics, etc.)
- **Relationships** → Connections to other entities
- **History tables** → Audit trails for fields that change over time

**The pragmatic rule:** If you need a field for every list view query, it belongs on core. If it's optional enrichment or needs history tracking, it attaches externally.

---

## Tenancy Model

All data is tenant-scoped. Every core entity includes `tenant_id`:

```yaml
common_fields:
  tenant_id:
    type: uuid
    required: true
    foreign_key: tenants.id
    description: All queries are tenant-scoped
    indexed: true
```

The `tenants` table is a system table (not a core entity):

```yaml
table: tenants
fields:
  id: uuid
  name: string
  slug: string          # URL-friendly identifier
  created_at: datetime
```

---

## The Four Pillars

### Person

A human being in the sales ecosystem.

```yaml
entity: person
table: persons

fields:
  id:
    type: uuid
    primary: true

  tenant_id:
    type: uuid
    foreign_key: tenants.id
    required: true

  # Identity
  email:
    type: string
    required: true
    description: Primary identifier for deduplication

  first_name:
    type: string
    required: true

  last_name:
    type: string
    required: true

  # System
  created_at:
    type: datetime
    default: now()

  updated_at:
    type: datetime
    default: now()

constraints:
  - unique: [tenant_id, email]
```

**That's it.** Phone numbers, addresses, social profiles, job history - all dimensions.

> **⚠️ Identity & Deduplication: Unsolved Problem**
>
> Email as the primary identifier is a starting point, not a complete solution. Real-world challenges:
> - People have multiple emails (work, personal)
> - Emails change when people change jobs
> - Corporate aliases (john@company.com vs jsmith@company.com)
> - Same person imported from multiple sources
>
> **Current approach:** Accept duplicates will occur. Surface potential duplicates to users periodically and let them merge manually. Automated deduplication is a future concern—get the core model working first.

---

### Organization

An entity that can purchase something.

```yaml
entity: organization
table: organizations

fields:
  id:
    type: uuid
    primary: true

  tenant_id:
    type: uuid
    foreign_key: tenants.id
    required: true

  # Identity
  name:
    type: string
    required: true

  domain:
    type: string
    description: Primary web domain, used for deduplication

  # Self-referential hierarchy
  parent_id:
    type: uuid
    foreign_key: organizations.id
    nullable: true
    description: Parent org for hierarchy (Amazon → AWS)

  # System
  created_at:
    type: datetime
    default: now()

  updated_at:
    type: datetime
    default: now()

constraints:
  - unique: [tenant_id, domain]
```

**Note:** `parent_id` is the ONE FK we keep on core - it's structural identity, not a dimension. See [Core Philosophy § When Direct FKs Are Allowed](./00-core-philosophy.md#when-direct-fks-are-allowed).

Firmographics, addresses, industry classification - all dimensions.

---

### Opportunity

A finite sales motion with a beginning and an end.

```yaml
entity: opportunity
table: opportunities

fields:
  id:
    type: uuid
    primary: true

  tenant_id:
    type: uuid
    foreign_key: tenants.id
    required: true

  name:
    type: string
    required: true

  # Core relationships (current snapshot)
  organization_id:
    type: uuid
    foreign_key: organizations.id
    required: true
    description: Primary target organization

  owner_id:
    type: uuid
    foreign_key: users.id
    required: true
    description: Current owner

  state_id:
    type: uuid
    foreign_key: deal_states.id
    required: true
    description: Current stage

  # Core financials
  amount:
    type: decimal
    nullable: true

  currency:
    type: string
    default: "USD"

  # Core timeline
  expected_close_date:
    type: date
    nullable: true

  closed_at:
    type: datetime
    nullable: true

  # System
  created_at:
    type: datetime
    default: now()

  updated_at:
    type: datetime
    default: now()

# History tables for audit trails
history:
  state_history:
    table: opportunity_state_history
    tracks: state_id
    description: Stage changes over time

  ownership_history:
    table: opportunity_ownership_history
    tracks: owner_id
    description: Owner changes over time

# Optional relationships via junctions (rare cases)
relationships:
  additional_targets:
    type: many
    entity: organization
    through: opportunity_targets
    description: For consortium deals with multiple buyers

dimensions:
  products:
    type: many
    dimension: deal_products
    description: Line items (optional)

  extended_financials:
    type: one
    dimension: deal_extended_financials
    description: ARR, MRR, contract terms (optional)
```

**Core has what you need for pipeline views.** No joins required for:
- Deal name, amount, expected close
- Target organization (single FK)
- Current owner (single FK)
- Current stage (single FK)

**History tables provide audit trails** for fields that change:
- Stage transitions (when, by whom, how long in each stage)
- Ownership changes (who owned it when)

**Junctions/dimensions for optional complexity:**
- Multiple targets (consortium deals) — rare, use junction
- Line items — many, use dimension
- Extended financials (ARR, MRR, contract terms) — optional, use dimension

---

### Engagement

An interaction signal that informs everything else.

```yaml
entity: engagement
table: engagements

fields:
  id:
    type: uuid
    primary: true

  tenant_id:
    type: uuid
    foreign_key: tenants.id
    required: true

  # Identity
  type:
    type: enum
    values: [meeting, email, call, message, document, note]
    required: true

  subject:
    type: string
    nullable: true

  # Temporal (core to what an engagement IS)
  occurred_at:
    type: datetime
    required: true

  duration_minutes:
    type: integer
    nullable: true

  # Owner
  created_by:
    type: uuid
    foreign_key: users.id
    required: true

  # System
  created_at:
    type: datetime
    default: now()

  updated_at:
    type: datetime
    default: now()
```

**Connections to people, orgs, opportunities** - all via relationship junctions (engagement_participants, engagement_opportunities, etc.)

**Content** (transcript, summary, action items) - dimension set.

---

## What's NOT Here

These are handled elsewhere:

| Data | Where It Lives |
|------|---------------|
| Phone numbers | Dimension: `phone_numbers` + junction |
| Addresses | Dimension: `addresses` + junction |
| Social profiles | Dimension: `social_profiles` + junction |
| Firmographics | Dimension: `firmographics` + junction |
| Extended deal financials | Dimension: `deal_extended_financials` (ARR, MRR, contract terms) |
| Deal line items | Dimension: `deal_products` |
| Additional opportunity targets | Junction: `opportunity_targets` (consortium deals) |
| Stage change history | History: `opportunity_state_history` |
| Ownership change history | History: `opportunity_ownership_history` |
| Job history | Relationship: `person_organization_employment` |
| Org chart | Relationship: `person_person_reporting` |
| Deal roles | Relationship: `person_opportunity_role` |
| Meeting participants | Relationship: `engagement_participants` |

---

## System Entities

These entities support the platform but are not part of the canonical sales model.

> **v1 → v2 Name Migration**
>
> | v1 Name | v2 Name | Notes |
> |---------|---------|-------|
> | Contact | **Person** | People exist independent of employer |
> | Account | **Organization** | Companies with hierarchy support |
> | Organization (WorkOS tenant root) | **Tenant** | Auth/identity, not a sales entity |
>
> The v1 `Organization` entity was the multi-tenant auth root (WorkOS). In v2, `Organization` is reclaimed for the sales entity (what v1 called `Account`). The auth root becomes the `tenants` system table.

### User

Someone who logs into the application. Distinct from Person (external contacts).

```yaml
entity: user
table: users

fields:
  id:
    type: uuid
    primary: true

  tenant_id:
    type: uuid
    foreign_key: tenants.id
    required: true

  email:
    type: string
    required: true

  # Optional link to Person (if tracking internal team as relationship entities)
  person_id:
    type: uuid
    foreign_key: persons.id
    nullable: true
    description: Link to Person record if modeling this user in the relationship graph

  # System
  created_at:
    type: datetime
    default: now()

  updated_at:
    type: datetime
    default: now()

constraints:
  - unique: [tenant_id, email]
```

**User vs Person:**
- **User** — Auth, permissions, ownership. Someone who logs in.
- **Person** — Sales ecosystem. Employment history, deal roles, engagements.
- Most Users don't need a Person link. Only link if you want to track your internal team's relationships.

---

## Supporting Entities

These entities exist to support relationships and state management.

### Deal States (Configurable Stages)

```yaml
entity: deal_state
table: deal_states

fields:
  id: uuid
  org_id:
    type: uuid
    nullable: true            # null = system defaults
    foreign_key: organizations.id
  name: string                # "prospecting"
  display_name: string        # "Prospecting"
  state_type:
    type: enum
    values: [open, won, lost, stalled]
  sort_order: integer
  probability_default: integer
  color: string

constraints:
  - unique: [org_id, name]
```

### Deal State Transitions

```yaml
entity: deal_state_transition
table: deal_state_transitions

fields:
  id: uuid
  from_state_id:
    type: uuid
    foreign_key: deal_states.id
  to_state_id:
    type: uuid
    foreign_key: deal_states.id
  requires_reason: boolean
  auto_fields: json           # Fields to prompt when transitioning
```

### Opportunity State History

Tracks stage changes for audit trail. Created automatically when `opportunity.state_id` changes.

```yaml
entity: opportunity_state_history
table: opportunity_state_history

fields:
  id: uuid
  opportunity_id:
    type: uuid
    foreign_key: opportunities.id
  from_state_id:
    type: uuid
    foreign_key: deal_states.id
    nullable: true            # null on first state
  to_state_id:
    type: uuid
    foreign_key: deal_states.id
  changed_at: datetime
  changed_by:
    type: uuid
    foreign_key: users.id

computed:
  duration_in_previous:
    type: interval
    description: Time spent in from_state before this transition
```

### Opportunity Ownership History

Tracks owner changes for audit trail. Created automatically when `opportunity.owner_id` changes.

```yaml
entity: opportunity_ownership_history
table: opportunity_ownership_history

fields:
  id: uuid
  opportunity_id:
    type: uuid
    foreign_key: opportunities.id
  from_owner_id:
    type: uuid
    foreign_key: users.id
    nullable: true            # null on creation
  to_owner_id:
    type: uuid
    foreign_key: users.id
  changed_at: datetime
  changed_by:
    type: uuid
    foreign_key: users.id
```

### Opportunity Targets (Additional)

For consortium deals where multiple organizations are buyers. The primary target is `opportunity.organization_id`. This table is for *additional* targets only.

```yaml
entity: opportunity_target
table: opportunity_targets

fields:
  id: uuid
  opportunity_id:
    type: uuid
    foreign_key: opportunities.id
  organization_id:
    type: uuid
    foreign_key: organizations.id
  target_type:
    type: enum
    values: [consortium, partner_through, influencer]
  added_at: datetime

constraints:
  - unique: [opportunity_id, organization_id]
```

---

## External IDs

For CRM sync, external IDs attach as a dimension:

```yaml
dimension_set:
  name: external_ids
  applies_to: [person, organization, opportunity, engagement]
  cardinality: many  # Can sync to multiple CRMs

  fields:
    provider:
      type: enum
      values: [salesforce, hubspot, dynamics, pipedrive]
    external_id:
      type: string
    external_object:
      type: string  # "Contact", "Account", "Opportunity"
    last_synced_at:
      type: datetime
```

This keeps sync concerns out of core entities entirely.

---

## Example Dimensions

### Deal Extended Financials

For deals that need more than just `amount` and `currency` (which are on core).

```yaml
dimension_set:
  name: deal_extended_financials
  applies_to: [opportunity]
  cardinality: one

  fields:
    mrr:
      type: decimal
      nullable: true
    arr:
      type: decimal
      nullable: true
    contract_length_months:
      type: integer
      nullable: true
    payment_terms:
      type: enum
      values: [monthly, quarterly, annual, upfront]
      nullable: true
    discount_percent:
      type: decimal
      nullable: true
```

### Deal Products (Line Items)

```yaml
dimension_set:
  name: deal_products
  applies_to: [opportunity]
  cardinality: many

  fields:
    product_name:
      type: string
      required: true
    quantity:
      type: integer
      default: 1
    unit_price:
      type: decimal
      required: true
    discount_percent:
      type: decimal
      nullable: true
    total:
      type: computed
      compute: "quantity * unit_price * (1 - (discount_percent ?? 0) / 100)"
```

---

## Summary

| Entity | Core Fields | Attach Externally |
|--------|-------------|-------------------|
| **Person** | id, tenant_id, email, name | Addresses, phones, social profiles, job history |
| **Organization** | id, tenant_id, name, domain, parent_id | Firmographics, addresses |
| **Opportunity** | id, tenant_id, name, organization_id, owner_id, state_id, amount, currency, expected_close_date, closed_at | Stage history, ownership history, line items, extended financials |
| **Engagement** | id, tenant_id, type, subject, occurred_at, duration, created_by | Participants, content, related opportunities |

**The balance:**
- Core fields = what you need for list views (no joins)
- History tables = audit trails for changing fields
- Dimensions = optional enrichment
- Junctions = rare multi-relationships

---

## Related Documents

- [Core Philosophy](./00-core-philosophy.md) - Why this structure
- [Dimension Sets](./02-dimension-sets.md) - How attributes attach
- [Relationship Taxonomy](./03-relationship-taxonomy.md) - How entities connect
