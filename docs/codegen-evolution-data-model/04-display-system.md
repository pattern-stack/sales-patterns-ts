# Display System

> **Status:** Living Document
> **Owner:** Data Architecture
> **Last Updated:** 2025-01-27

---

## Overview

The display system defines how entities present themselves in different contexts. It is:

- **Declarative** - Defined in YAML alongside entity structure
- **Composable** - Dimensions and relationships export their own display definitions
- **Type-safe** - All paths are validated at compile time
- **Local-first friendly** - Designed for Electric SQL where all resolution happens client-side

---

## Core Concepts

### Entities Define Their Own Presentation

Each entity defines how it looks when:
- Referenced by another entity (`as_reference`, `as_chip`, `as_option`)
- Displayed in a table (`columns`, `include`)
- Shown in detail view (`as_card`, `as_detail`)

```yaml
entity: organization

display:
  # When this entity is referenced by FK elsewhere
  as_reference:
    primary: name
    secondary: domain
    avatar: logo_url

  # When shown in a dropdown/select
  as_option:
    label: name
    description: domain
    searchable: [name, domain]

  # Columns this entity exports for table views
  columns:
    name:
      label: "Account"
      type: text
      sortable: true
    domain:
      label: "Domain"
      type: text

  # What this entity includes in its column export
  include:
    - firmographics
    - addresses
```

### Dimensions Define Column Representations

Dimensions define how their fields render as columns:

```yaml
dimension_set:
  name: deal_financials
  applies_to: [opportunity]

  fields:
    amount: decimal
    currency: string
    mrr: decimal
    arr: decimal
    contract_length_months: integer

  display:
    # When shown as a single cell
    as_cell:
      primary: amount
      format: currency

    # When shown as a summary chunk (multiple fields, one unit)
    as_summary:
      label: "Financials"
      layout: inline
      fields:
        - { field: amount, label: "Amount", format: currency }
        - { field: arr, label: "ARR", format: currency, secondary: true }

    # Individual columns available
    columns:
      amount:
        label: "Amount"
        type: currency
        sortable: true
        filterable: true
        default: true
      arr:
        label: "ARR"
        type: currency
        sortable: true
        default: false
      mrr:
        label: "MRR"
        type: currency
        sortable: true
        default: false
      contract_length_months:
        label: "Contract"
        type: text
        format: "${value} mo"
        default: false
```

### Relationships Resolve Through the Graph

When an entity includes a relationship, it gets what that entity exports:

```yaml
entity: opportunity

display:
  columns:
    name:
      label: "Opportunity"
      type: text
      required: true

    currentState:
      label: "Stage"
      type: badge

  # Paths to column sources
  include:
    - financials           # This entity's dimension
    - target               # Relationship → gets Organization's exports
    - owner                # Relationship → gets User's exports

  # What's visible by default
  defaults:
    - name
    - target               # Renders as organization.as_reference
    - owner                # Renders as user.as_reference
    - currentState
    - financials.amount
```

---

## The Include/Export Pattern

### Entities Control Their Exports

When you include a relationship, you get what that entity exports:

```
Opportunity includes: target
        ↓
Organization exports: [name, domain, firmographics.*, addresses.*]
        ↓
Available columns: target.name, target.domain, target.firmographics.industry, ...
```

Organization controls its exports:

```yaml
# organization.yaml
display:
  columns:
    name: { ... }
    domain: { ... }

  include:
    - firmographics    # Included in export
    - addresses        # Included in export
    # socialProfiles   # NOT exported
```

### Explicit Deep Paths

You can reach beyond what's exported if needed:

```yaml
# opportunity.yaml
display:
  include:
    - target                       # Gets org's exports
    - target.socialProfiles        # Explicitly include even though org didn't export
```

### Path Resolution

```
opportunity
    ├── financials                 → deal_financials (dimension on self)
    │   ├── .amount
    │   ├── .arr
    │   └── ...
    │
    ├── target                     → organization (relationship)
    │   ├── .name                  (org's column)
    │   ├── .domain                (org's column)
    │   ├── .firmographics         → firmographics (org's dimension)
    │   │   ├── .industry
    │   │   └── .employeeCount
    │   └── .addresses             → addresses (org's dimension)
    │
    └── owner                      → user (relationship)
        ├── .firstName
        ├── .lastName
        └── .email
```

---

## Display Contexts

### as_reference

How the entity appears when referenced by FK in another entity's table or form.

```yaml
display:
  as_reference:
    primary: name                          # Main text
    secondary: domain                      # Subtext
    avatar: logo_url                       # Optional image
    badge: status                          # Optional badge
    meta: "${firmographics.employeeCount} employees"  # Optional metadata
```

Generates:

```typescript
interface OrganizationReference {
  primary: string;
  secondary: string | null;
  avatar: string | null;
  badge: string | null;
  meta: string | null;
}

// Usage
organizationStore.display.asReference(org)
// → { primary: "Acme Corp", secondary: "acme.com", avatar: "...", ... }
```

### as_option

How the entity appears in dropdowns and select inputs.

```yaml
display:
  as_option:
    label: name
    description: domain
    searchable: [name, domain, firmographics.industry]
    group_by: firmographics.industry       # Optional grouping
```

### as_summary

How a dimension renders as a condensed chunk (multiple values, one logical unit).

```yaml
display:
  as_summary:
    label: "Financials"
    layout: inline                         # inline | stacked
    fields:
      - { field: amount, label: "Amount", format: currency }
      - { field: arr, label: "ARR", format: currency, secondary: true }
```

Renders as a single table cell with multiple values:

```
┌─────────────────────────┐
│ $50,000 · ARR: $600K    │
└─────────────────────────┘
```

### columns

Individual column definitions for table views.

```yaml
display:
  columns:
    fieldName:
      label: "Display Label"
      type: text | currency | date | badge | entity_reference | computed
      sortable: boolean
      filterable: boolean
      align: left | center | right
      width: number | flex
      default: boolean                     # Shown by default
      required: boolean                    # Cannot be hidden
      format: string                       # Format template

      # For badge type
      badge_map:
        field: stateType
        OPEN: { color: blue, label: "Active" }
        WON: { color: green, label: "Won" }

      # For computed type
      compute: "daysSince(lastEngagement.occurredAt)"
```

---

## Type Generation

### Column Path Types

The compiler generates typed paths for each entity:

```typescript
// Generated: types/opportunity.paths.ts

export type OpportunityColumnPath =
  // Core columns
  | 'name'
  | 'currentState'
  | 'expectedCloseDate'

  // Dimension: financials
  | 'financials'              // Summary
  | 'financials.amount'
  | 'financials.arr'
  | 'financials.mrr'
  | 'financials.contractLengthMonths'

  // Relationship: target → Organization
  | 'target'                  // Reference
  | 'target.name'
  | 'target.domain'
  | 'target.firmographics'
  | 'target.firmographics.industry'
  | 'target.firmographics.employeeCount'
  | 'target.firmographics.annualRevenue'
  | 'target.addresses'

  // Relationship: owner → User
  | 'owner'                   // Reference
  | 'owner.firstName'
  | 'owner.lastName'
  | 'owner.email';
```

### Store Types

```typescript
// Generated: stores/opportunity.store.ts

interface Opportunity {
  // Core
  id: string;
  name: string;
  createdAt: Date;
  updatedAt: Date;

  // Relationships (resolved from local store)
  target: Organization | null;
  targets: Organization[];
  owner: User | null;
  currentState: DealState | null;
  stateHistory: DealState[];

  // Dimensions (resolved from local store)
  financials: DealFinancials | null;
  products: DealProduct[];
}

interface OpportunityStore {
  get(id: string): Opportunity;

  display: {
    asReference(opp: Opportunity): OpportunityReference;
    asOption(opp: Opportunity): OpportunityOption;
  };

  columns: OpportunityColumnCatalog;
}
```

### Column Catalog Types

```typescript
// Generated: columns/opportunity.columns.ts

export interface OpportunityColumnCatalog {
  core: {
    name: ColumnDefinition<Opportunity>;
    currentState: ColumnDefinition<Opportunity>;
    expectedCloseDate: ColumnDefinition<Opportunity>;
  };

  dimensions: {
    financials: {
      _summary: SummaryColumnDefinition<Opportunity>;
      amount: ColumnDefinition<Opportunity>;
      arr: ColumnDefinition<Opportunity>;
      mrr: ColumnDefinition<Opportunity>;
    };
  };

  relationships: {
    target: {
      _reference: ReferenceColumnDefinition<Opportunity, Organization>;
      name: ColumnDefinition<Opportunity>;
      domain: ColumnDefinition<Opportunity>;
      firmographics: {
        _summary: SummaryColumnDefinition<Opportunity>;
        industry: ColumnDefinition<Opportunity>;
        employeeCount: ColumnDefinition<Opportunity>;
      };
    };
    owner: {
      _reference: ReferenceColumnDefinition<Opportunity, User>;
      email: ColumnDefinition<Opportunity>;
    };
  };
}
```

---

## The Compiler

### What It Does

The display compiler:

1. **Parses** all entity, dimension, and relationship YAML
2. **Resolves** the full graph of paths
3. **Validates** all path references exist
4. **Generates** TypeScript types for paths, stores, and columns
5. **Generates** runtime resolvers for display functions

### Validation Rules

```
✓ Path 'target.firmographics.industry' is valid
  opportunity → target (relationship) → organization
  organization → firmographics (dimension)
  firmographics → industry (field)

✗ Path 'target.firmographics.foo' is invalid
  Error: 'foo' does not exist on dimension 'firmographics'
  Available fields: industry, employeeCount, annualRevenue, ...

✗ Path 'target.socialProfiles' is invalid
  Error: Organization does not export 'socialProfiles'
  Hint: Add to organization.display.include or use explicit path
```

### Compilation Steps

```
┌─────────────────────────────────────────────────────────────────┐
│  1. PARSE                                                        │
│     Load all YAML: entities, dimensions, relationships          │
└─────────────────────────┬───────────────────────────────────────┘
                          ▼
┌─────────────────────────────────────────────────────────────────┐
│  2. BUILD GRAPH                                                  │
│     Create node for each entity/dimension                        │
│     Create edges for relationships and dimension attachments     │
└─────────────────────────┬───────────────────────────────────────┘
                          ▼
┌─────────────────────────────────────────────────────────────────┐
│  3. RESOLVE EXPORTS                                              │
│     For each entity, compute full export set                     │
│     Walk include paths, merge column definitions                 │
└─────────────────────────┬───────────────────────────────────────┘
                          ▼
┌─────────────────────────────────────────────────────────────────┐
│  4. VALIDATE PATHS                                               │
│     Check all referenced paths exist                             │
│     Check circular dependencies                                  │
│     Check type compatibility                                     │
└─────────────────────────┬───────────────────────────────────────┘
                          ▼
┌─────────────────────────────────────────────────────────────────┐
│  5. GENERATE                                                     │
│     TypeScript types (paths, stores, columns)                    │
│     Runtime resolvers (display functions)                        │
│     JSON schema for YAML autocomplete                            │
└─────────────────────────────────────────────────────────────────┘
```

### Generated Artifacts

```
generated/
├── types/
│   ├── opportunity.paths.ts       # Column path union types
│   ├── organization.paths.ts
│   └── ...
│
├── stores/
│   ├── opportunity.store.ts       # Store with typed relations
│   ├── organization.store.ts
│   └── ...
│
├── columns/
│   ├── opportunity.columns.ts     # Column catalog with resolvers
│   ├── organization.columns.ts
│   └── ...
│
├── display/
│   ├── opportunity.display.ts     # Display resolver functions
│   ├── organization.display.ts
│   └── ...
│
└── schema/
    └── entity.schema.json         # JSON schema for YAML autocomplete
```

---

## YAML Autocomplete

The compiler generates a JSON schema for IDE support:

```json
{
  "$schema": "http://json-schema.org/draft-07/schema#",
  "definitions": {
    "opportunityIncludePath": {
      "enum": [
        "financials",
        "financials.amount",
        "financials.arr",
        "target",
        "target.name",
        "target.firmographics",
        "target.firmographics.industry",
        "owner",
        "owner.email"
      ]
    }
  }
}
```

VS Code with YAML extension provides autocomplete:

```yaml
display:
  include:
    - fin|
      # ↳ Suggests: financials, financials.amount, financials.arr, ...
```

---

## Runtime Resolution

### Store Access Pattern

```typescript
// All resolution happens locally (Electric SQL)

const opp = opportunityStore.get(id);

// Relations are lazy-loaded getters that resolve from local store
opp.target                    // → Organization (resolved locally)
opp.target.name              // → "Acme Corp"
opp.target.firmographics     // → Firmographics (resolved locally)
opp.target.firmographics.industry  // → "Technology"
opp.financials               // → DealFinancials (resolved locally)
opp.financials.amount        // → 50000
```

### Display Resolution

```typescript
// Get display representation
const display = opportunityStore.display.asReference(opp);
// {
//   primary: "Acme Expansion",
//   secondary: "Negotiation • Acme Corp",
//   badge: { color: "blue", label: "Active" },
//   meta: "$50,000"
// }

// Get column value
const amountCol = opportunityColumns.dimensions.financials.amount;
amountCol.getValue(opp);     // → 50000
amountCol.render(opp);       // → <CurrencyCell value={50000} />
```

### Table Component

```tsx
function OpportunityTable({ opportunities }: Props) {
  const { visibleColumns } = useColumnPreferences('opportunity');

  // Resolve column definitions from catalog
  const columns = useMemo(() =>
    visibleColumns.map(path => resolveColumn(opportunityColumns, path)),
    [visibleColumns]
  );

  return (
    <DataTable
      data={opportunities}
      columns={columns}
      columnPicker={{
        catalog: opportunityColumns,
        selected: visibleColumns,
      }}
    />
  );
}
```

---

## Summary

| Concept | What It Is |
|---------|------------|
| **Entity display** | How an entity presents itself in different contexts |
| **Dimension display** | How a dimension's fields render as columns or summaries |
| **Include** | Paths to column sources (dimensions, relationships) |
| **Export** | What an entity makes available when included by others |
| **Column catalog** | Full tree of available columns with resolvers |
| **Compiler** | Validates paths, generates types, creates runtime resolvers |

The display system is declarative (YAML), type-safe (compiled), and composable (entities export, others include).

---

## Related Documents

- [Core Philosophy](./00-core-philosophy.md) - Why this structure
- [Entity Definitions](./01-entity-definitions.md) - Core entity specs
- [Dimension Sets](./02-dimension-sets.md) - How attributes attach
- [Relationship Taxonomy](./03-relationship-taxonomy.md) - Edge types between entities
