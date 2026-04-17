# Dimension Sets

> **Status:** Living Document
> **Owner:** Data Architecture
> **Last Updated:** 2025-01-27

---

## What Are Dimension Sets?

Dimension sets are **reusable attribute groups** that extend core entities without polluting them.

They are not a separate system. They are **entities**, generated through the same codegen pipeline, with metadata that describes how they attach to core entities.

```
dimension_set: address
        ↓
  codegen pipeline
        ↓
┌─────────────────────────────────────────┐
│  Generated artifacts:                   │
│  • addresses table (Drizzle)            │
│  • person_addresses junction            │
│  • org_addresses junction               │
│  • Address entity class                 │
│  • AddressRepository (with lazy-load)   │
│  • AddressDTO                           │
│  • address collection (frontend)        │
│  • address columns (frontend)           │
└─────────────────────────────────────────┘
```

---

## When to Use Dimensions

Dimensions are for **optional attributes** and **multi-value relationships**. They attach via junction tables.

**Use dimensions when:**
- The data is optional enrichment (not every entity needs it)
- Cardinality is many (phone numbers, addresses, line items)
- The same attribute type applies to multiple entities (addresses for both Person and Organization)
- You want relationship metadata (is_primary, address_type, valid_from/to)

**Don't use dimensions when:**
- Every list view needs the field (put it on core)
- It's a simple 1:1 required relationship (use direct FK)

See [Core Philosophy § When Direct Fields Belong on Core](./00-core-philosophy.md#when-direct-fields-belong-on-core) for the decision criteria.

### Example: Addresses

Addresses are a good dimension because:
- Optional (not every person has an address on file)
- Many-to-one (person can have home, work, mailing addresses)
- Multi-entity (applies to Person and Organization)
- Has relationship metadata (is_primary, address_type)

```
┌──────────────┐     ┌─────────────────────┐     ┌──────────────┐
│    persons   │     │  person_addresses   │     │  addresses   │
├──────────────┤     ├─────────────────────┤     ├──────────────┤
│ id           │◄────│ person_id           │     │ id           │
│ email        │     │ address_id          │────►│ street       │
│ first_name   │     │ is_primary          │     │ city         │
│ last_name    │     │ address_type        │     │ state        │
└──────────────┘     └─────────────────────┘     └──────────────┘
```

### Why Junctions for Dimensions?

| Concern | Resolution |
|---------|------------|
| "More tables" | Codegen handles it - you define once, system generates |
| "Performance" | Proper indexing on junction FKs - non-issue for optional data |
| "Extra joins" | Lazy-load by default - only fetch when needed |
| "Complexity" | Abstracted by repositories and frontend collections |

**Benefits:**
- Core entities stay focused on essential fields
- Cardinality can change without migrating core table
- Relationship metadata (is_primary, type, validity) has a natural home
- Same dimension can apply to multiple entity types

---

## Cardinality Is a Constraint

Whether an entity can have ONE or MANY of a dimension is enforced by constraints on the junction table, not by structural differences.

```sql
-- cardinality: one
-- Person can have only ONE birth hospital
CREATE TABLE person_birth_hospitals (
  person_id UUID REFERENCES persons(id),
  hospital_id UUID REFERENCES hospitals(id),
  UNIQUE (person_id)  -- Enforces ONE
);

-- cardinality: many
-- Person can have MANY phone numbers
CREATE TABLE person_phone_numbers (
  person_id UUID REFERENCES persons(id),
  phone_number_id UUID REFERENCES phone_numbers(id),
  is_primary BOOLEAN DEFAULT false
  -- No unique constraint on person_id - allows MANY
);
```

Same pattern, different constraint. Codegen reads `cardinality` from YAML and applies the appropriate constraint.

---

## Multi-Entity Dimensions

When a dimension applies to multiple entity types, we generate a junction table per entity type.

```yaml
dimension_set:
  name: address
  applies_to: [person, organization]
  cardinality: many
```

Generates:

```
addresses (standalone)
├── id
├── street
├── city
├── state
├── postal_code
└── country

person_addresses          org_addresses
├── person_id ──► persons  ├── org_id ──► organizations
├── address_id             ├── address_id
├── is_primary             ├── is_primary
└── address_type           └── address_type
```

**No polymorphic columns.** The YAML declares associations, codegen generates the junction tables. Type safety preserved.

---

## Junction Table Metadata

Junction tables aren't just FK pairs. They carry **relationship-specific metadata**:

```yaml
junction: person_addresses
fields:
  person_id: uuid (FK)
  address_id: uuid (FK)
  # Relationship-specific fields:
  is_primary: boolean
  address_type: enum [home, work, mailing, other]
  valid_from: date
  valid_to: date?
```

This metadata describes the **relationship**, not the address itself:
- Is this their primary address? (relationship)
- What type of address is this for them? (relationship)
- When was this their address? (relationship, temporal)

The address entity just holds address data. The junction holds what that address means to that person.

---

## YAML Definition Pattern

```yaml
# dimensions/address.yaml

dimension_set:
  name: address
  description: Physical or mailing address

  # Which core entities can this attach to?
  applies_to:
    - person
    - organization

  # One or many per parent entity?
  cardinality: many

  # Fields on the dimension entity itself
  fields:
    street_line_1:
      type: string
      required: true
    street_line_2:
      type: string
      required: false
    city:
      type: string
      required: true
    state:
      type: string
      required: false
    postal_code:
      type: string
      required: true
    country:
      type: string
      required: true
      default: "US"

  # Fields on the junction tables (relationship metadata)
  junction_fields:
    is_primary:
      type: boolean
      default: false
    address_type:
      type: enum
      choices: [home, work, billing, shipping, hq, branch, mailing, other]
      required: true
    valid_from:
      type: date
      required: false
    valid_to:
      type: date
      required: false
```

---

## Example Dimension Sets

These are **illustrative patterns**, not prescriptive specs. The system is extensible - define what you need.

### Single-Entity Dimensions

```yaml
# Only applies to person - but still uses junction
dimension_set:
  name: contact_preferences
  applies_to: [person]
  cardinality: one  # Unique constraint on person_id
  fields:
    preferred_channel: enum [email, phone, slack, text]
    timezone: string
    do_not_contact: boolean
    best_time_to_reach: string
```

```yaml
dimension_set:
  name: social_profiles
  applies_to: [person]
  cardinality: one
  fields:
    linkedin_url: url
    twitter_handle: string
    github_username: string
```

### Multi-Entity Dimensions

```yaml
dimension_set:
  name: address
  applies_to: [person, organization]
  cardinality: many
  fields:
    street: string
    city: string
    state: string
    postal_code: string
    country: string
  junction_fields:
    is_primary: boolean
    address_type: enum [home, work, billing, shipping, hq, branch]
```

```yaml
dimension_set:
  name: phone_number
  applies_to: [person, organization]
  cardinality: many
  fields:
    number: string
    country_code: string
    extension: string?
  junction_fields:
    is_primary: boolean
    phone_type: enum [mobile, work, home, fax, main]
```

### Entity-Specific Dimensions

```yaml
# Only for organizations
dimension_set:
  name: firmographics
  applies_to: [organization]
  cardinality: one
  fields:
    industry: string
    sub_industry: string
    employee_count: integer
    annual_revenue: decimal
    funding_stage: enum [bootstrapped, seed, series_a, series_b, series_c, public, private_equity]
    founded_year: integer
    fiscal_year_end: enum [jan, feb, mar, apr, may, jun, jul, aug, sep, oct, nov, dec]
```

```yaml
# Only for opportunities
dimension_set:
  name: deal_financials
  applies_to: [opportunity]
  cardinality: one
  fields:
    amount: decimal
    currency: string
    mrr: decimal
    arr: decimal
    contract_length_months: integer
    payment_terms: enum [monthly, quarterly, annual, upfront]
    discount_percent: decimal
```

---

## How Dimensions Load

Dimensions are **lazy-loaded by default**. Core entity queries don't pay the join cost unless you explicitly request dimensions.

```typescript
// Just the person - no dimension joins
const person = await personRepo.findById(id);

// Person with specific dimensions - explicit
const personWithAddress = await personRepo.findById(id, {
  include: ['addresses', 'social_profiles']
});

// Frontend: dimensions load on-demand
const { data: person } = usePerson(id);
const { data: addresses } = usePersonAddresses(person.id, { enabled: !!person });
```

The codegen generates:
- Repository methods with optional `include` for eager loading
- Separate query hooks per dimension for frontend lazy loading
- Proper indexes on all junction table FKs

---

## Summary

| Principle | Implementation |
|-----------|----------------|
| Dimensions are for optional/many data | Essential fields go on core, enrichment goes in dimensions |
| Dimensions are entities | Generated through same codegen pipeline |
| Junctions for attachment | Dimensions attach via junction tables with metadata |
| Cardinality = constraint | `one` = unique constraint, `many` = no constraint |
| Multi-entity = multi-junction | One junction table per applicable entity type |
| Junction carries metadata | Relationship-specific fields on junction, not dimension |
| Lazy-load by default | Core queries don't pay for unused dimensions |

---

## Dynamic / User-Defined Fields

Dimension sets are **codegen-time** — they are defined in YAML and generated into typed schemas, repositories, and frontend hooks. They cannot be created by end-users at runtime.

However, real CRM customers have custom fields that cannot be anticipated at codegen time. This is an open architectural decision:

| Option | Tradeoffs |
|--------|-----------|
| **Slim EAV alongside dimensions** | Keep a FieldDefinition + FieldValue pair for truly custom fields. Dimensions handle known fields, EAV handles unknown. Familiar pattern (v1 uses this). Downside: two query paths for fields. |
| **JSONB extension columns** | Add a `custom_fields jsonb` column to core entities. Validate at runtime with Zod. Downside: no schema at rest, harder to query/index. |
| **Fast codegen + migration** | Make codegen fast enough that adding a field is a config-time operation (YAML → generate → migrate → deploy). Downside: requires deployment for new fields, not self-service. |

**Current recommendation:** Start with option 3 (fast codegen) for v2 launch. The canonical model covers the vast majority of CRM fields. If true user-defined fields are needed post-launch, option 1 (slim EAV) is the proven fallback. Do not add JSONB extension columns — they defeat the type safety that dimension sets provide.

---

## Related Documents

- [Core Philosophy](./00-core-philosophy.md) - Why canonical model, the four pillars
- [Entity Definitions](./01-entity-definitions.md) - Core entity field specs
- [Relationship Taxonomy](./03-relationship-taxonomy.md) - Edge types between entities
- [Display System](./04-display-system.md) - Column catalogs and type generation
