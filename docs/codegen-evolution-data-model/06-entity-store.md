# Entity Store

> **Status:** Living Document
> **Owner:** Data Architecture
> **Last Updated:** 2025-01-28

---

## Overview

The Entity Store is the unified data access layer for the frontend. It provides:

- **Single API** for all entity access regardless of sync mode
- **Relationship resolution** via local collection lookups
- **Real-time reactivity** through TanStack DB + Electric SQL
- **Type-safe hooks** generated from entity definitions

```typescript
// Unified access pattern
const { data: opportunities } = store.entities.opportunities.useList()
const organization = store.resolve.organization(opportunity.organizationId)
```

---

## Design Principles

1. **Local-first resolution** - All FK lookups happen client-side from synced collections
2. **Minimal generation** - Generate wiring only; complex logic lives in framework
3. **Uniform API** - Same consumption pattern for all entities
4. **Type safety** - Full autocomplete via generated types

---

## Store Structure

```typescript
interface Store {
  // Entity hooks by name
  entities: {
    opportunities: EntityHooks<Opportunity>
    organizations: EntityHooks<Organization>
    persons: EntityHooks<Person>
    users: EntityHooks<User>
    deal_states: EntityHooks<DealState>
  }

  // FK resolution (singular names)
  resolve: {
    opportunity: (id: string | null) => Opportunity | undefined
    organization: (id: string | null) => Organization | undefined
    person: (id: string | null) => Person | undefined
    user: (id: string | null) => User | undefined
    dealState: (id: string | null) => DealState | undefined
  }

  // Batch lookups for rendering
  lookups: {
    build: () => Record<string, Map<string, unknown>>
    current: Record<string, Map<string, unknown>> | null
    clear: () => void
  }

  // Direct collection access (advanced)
  collections: Record<string, Collection<unknown>>
}
```

---

## Entity Hooks

Each entity exposes a standard hook interface:

```typescript
interface EntityHooks<TEntity, TCreate, TUpdate> {
  // Queries
  useList: (options?: UseListOptions<TEntity>) => UseListResult<TEntity>
  useById: (id: string | null) => UseGetResult<TEntity>

  // Mutations (optimistic with Electric)
  insert: (data: TCreate) => void
  update: (id: string, updater: (draft: TEntity) => void) => void
  delete: (id: string) => void

  // Direct collection access
  collection: Collection<TEntity>
}
```

### useList Options

```typescript
interface UseListOptions<TEntity> {
  // Client-side filtering
  where?: Partial<Record<keyof TEntity, unknown>>

  // Sorting
  orderBy?: { field: keyof TEntity; direction: 'asc' | 'desc' }

  // Enable/disable
  enabled?: boolean
}
```

### Usage Examples

```typescript
// Basic list
const { data, isLoading } = store.entities.opportunities.useList()

// Filtered list
const { data: activeOpps } = store.entities.opportunities.useList({
  where: { stateId: activeStateId },
  orderBy: { field: 'expectedCloseDate', direction: 'asc' }
})

// Single entity
const { data: opp } = store.entities.opportunities.useById(id)

// Mutations (optimistic - UI updates instantly)
store.entities.opportunities.insert({
  name: 'New Deal',
  organizationId: orgId,
  ownerId: userId,
  stateId: defaultStateId,
})

store.entities.opportunities.update(id, (draft) => {
  draft.amount = 50000
  draft.expectedCloseDate = new Date('2025-03-15')
})

store.entities.opportunities.delete(id)
```

---

## Relationship Resolution

### The Problem

Entities store foreign keys, not denormalized data:

```typescript
// Opportunity from Electric
{
  id: 'opp-1',
  name: 'Acme Deal',
  organizationId: 'org-123',  // FK, not organization name
  ownerId: 'user-456',        // FK, not user name
  stateId: 'state-789',       // FK, not state name
}
```

### The Solution: `store.resolve`

Since all collections sync locally via Electric, FK resolution is instant:

```typescript
// Resolve single FK
const organization = store.resolve.organization(opportunity.organizationId)
const owner = store.resolve.user(opportunity.ownerId)
const state = store.resolve.dealState(opportunity.stateId)

// Use resolved data
<span>{organization?.name}</span>
<span>{owner?.email}</span>
<Badge color={state?.color}>{state?.name}</Badge>
```

### Implementation

```typescript
// Generated in store
resolve: {
  organization: (id) => {
    if (!id) return undefined
    return organizationCollection.state.get(id)
  },
  user: (id) => {
    if (!id) return undefined
    return userCollection.state.get(id)
  },
  // ... etc
}
```

### Batch Resolution with Lookups

For rendering lists, build lookup maps once:

```typescript
function OpportunityTable({ opportunities }: Props) {
  // Build lookups once per render
  const lookups = useMemo(() => store.lookups.build(), [opportunities])

  return (
    <table>
      {opportunities.map(opp => (
        <tr key={opp.id}>
          <td>{opp.name}</td>
          <td>{lookups.organizations.get(opp.organizationId)?.name}</td>
          <td>{lookups.users.get(opp.ownerId)?.email}</td>
        </tr>
      ))}
    </table>
  )
}
```

### Join Queries (Advanced)

For complex queries with filtering across relations, use `useLiveQuery` directly:

```typescript
import { useLiveQuery } from '@tanstack/react-db'
import { eq, gt, and } from '@tanstack/db'

const { data } = useLiveQuery((q) =>
  q.from({ opp: opportunityCollection })
   .join({ org: organizationCollection }, ({ opp, org }) =>
     eq(opp.organizationId, org.id)
   )
   .where(({ opp }) => gt(opp.amount, 10000))
   .select(({ opp, org }) => ({
     ...opp,
     organizationName: org.name,
     organizationDomain: org.domain,
   }))
)
```

---

## Electric SQL Integration

### Collection Configuration

Each entity has an Electric-synced collection:

```typescript
export const opportunityCollection = createCollection(
  electricCollectionOptions({
    id: 'opportunities',
    shapeOptions: {
      url: new URL('/v1/shape', window.location.origin).toString(),
      params: { table: 'opportunities' },
      headers: { Authorization: getAuthorizationHeader },
      parser: { timestamptz: (date: string) => new Date(date) },
    },
    schema: opportunitySchema,
    getKey: (item) => item.id,
  })
)
```

### Sync Flow

```
┌─────────────────────────────────────────────────────────────────┐
│  PostgreSQL                                                      │
│  └── opportunities table                                        │
└─────────────────────┬───────────────────────────────────────────┘
                      │ Electric replication
                      ▼
┌─────────────────────────────────────────────────────────────────┐
│  Electric SQL Service (port 30000)                              │
│  └── /v1/shape?table=opportunities                              │
└─────────────────────┬───────────────────────────────────────────┘
                      │ HTTP shape stream
                      ▼
┌─────────────────────────────────────────────────────────────────┐
│  Caddy Proxy (port 3000)                                        │
│  └── /v1/shape* → Electric                                      │
└─────────────────────┬───────────────────────────────────────────┘
                      │
                      ▼
┌─────────────────────────────────────────────────────────────────┐
│  Frontend Collection                                            │
│  └── opportunityCollection.state (reactive Map)                 │
└─────────────────────┬───────────────────────────────────────────┘
                      │ useLiveQuery
                      ▼
┌─────────────────────────────────────────────────────────────────┐
│  React Components                                                │
│  └── store.entities.opportunities.useList()                     │
└─────────────────────────────────────────────────────────────────┘
```

### Optimistic Mutations

Mutations update the local collection instantly, then sync:

```typescript
// User clicks "Update Amount"
store.entities.opportunities.update(id, (draft) => {
  draft.amount = 75000  // UI updates immediately
})

// Behind the scenes:
// 1. Collection updated locally (instant)
// 2. API call to backend
// 3. Backend writes to Postgres
// 4. Electric syncs change back
// 5. Collection confirms (already matches)
```

---

## Generated Code Structure

```
apps/frontend/src/lib/
├── collections/           # Electric-synced collections
│   ├── opportunity.ts
│   ├── organization.ts
│   ├── person.ts
│   ├── user.ts
│   ├── deal_state.ts
│   └── index.ts
│
├── store/
│   ├── entities/          # Entity hooks
│   │   ├── opportunity.ts
│   │   ├── organization.ts
│   │   └── ...
│   │
│   └── index.ts           # Store assembly
│
└── generated/             # From codegen
    └── types/             # TypeScript types
```

### Entity Hooks File

```typescript
// store/entities/opportunity.ts
import { opportunityCollection } from '@/lib/collections/opportunity'
import { useLiveQuery } from '@tanstack/react-db'

export const opportunityHooks = {
  useList: (options = {}) => {
    const { data, isLoading } = useLiveQuery(opportunityCollection)
    return {
      data: data ?? [],
      isLoading,
    }
  },

  useById: (id: string | null) => {
    const { data, isLoading } = useLiveQuery(
      (q) => q.from({ item: opportunityCollection })
              .where(({ item }) => eq(item.id, id))
              .first(),
      [id]
    )
    return { data, isLoading }
  },

  insert: (data) => opportunityCollection.insert(data),
  update: (id, updater) => opportunityCollection.update(id, updater),
  delete: (id) => opportunityCollection.delete(id),

  collection: opportunityCollection,
}
```

### Store Assembly

```typescript
// store/index.ts
import { opportunityHooks } from './entities/opportunity'
import { organizationHooks } from './entities/organization'
import { personHooks } from './entities/person'
import { userHooks } from './entities/user'
import { dealStateHooks } from './entities/deal_state'

import { opportunityCollection } from '@/lib/collections/opportunity'
import { organizationCollection } from '@/lib/collections/organization'
// ... etc

export const store = {
  entities: {
    opportunities: opportunityHooks,
    organizations: organizationHooks,
    persons: personHooks,
    users: userHooks,
    deal_states: dealStateHooks,
  },

  resolve: {
    opportunity: (id) => id ? opportunityCollection.state.get(id) : undefined,
    organization: (id) => id ? organizationCollection.state.get(id) : undefined,
    person: (id) => id ? personCollection.state.get(id) : undefined,
    user: (id) => id ? userCollection.state.get(id) : undefined,
    dealState: (id) => id ? dealStateCollection.state.get(id) : undefined,
  },

  lookups: {
    build: () => ({
      opportunities: new Map(Array.from(opportunityCollection.state.values()).map(e => [e.id, e])),
      organizations: new Map(Array.from(organizationCollection.state.values()).map(e => [e.id, e])),
      persons: new Map(Array.from(personCollection.state.values()).map(e => [e.id, e])),
      users: new Map(Array.from(userCollection.state.values()).map(e => [e.id, e])),
      deal_states: new Map(Array.from(dealStateCollection.state.values()).map(e => [e.id, e])),
    }),
    current: null,
    clear: () => { store.lookups.current = null },
  },

  collections: {
    opportunities: opportunityCollection,
    organizations: organizationCollection,
    persons: personCollection,
    users: userCollection,
    deal_states: dealStateCollection,
  },
}
```

---

## Usage Patterns

### List Page with Resolved Relations

```typescript
function OpportunitiesPage() {
  const { data: opportunities, isLoading } = store.entities.opportunities.useList()

  if (isLoading) return <Spinner />

  return (
    <DataTable
      data={opportunities}
      columns={[
        { field: 'name', label: 'Opportunity' },
        {
          field: 'organizationId',
          label: 'Account',
          render: (id) => store.resolve.organization(id)?.name ?? '—'
        },
        {
          field: 'ownerId',
          label: 'Owner',
          render: (id) => store.resolve.user(id)?.email ?? '—'
        },
        {
          field: 'stateId',
          label: 'Stage',
          render: (id) => {
            const state = store.resolve.dealState(id)
            return state ? <Badge color={state.color}>{state.name}</Badge> : '—'
          }
        },
      ]}
    />
  )
}
```

### Detail Page with Mutations

```typescript
function OpportunityDetail({ id }: { id: string }) {
  const { data: opp, isLoading } = store.entities.opportunities.useById(id)

  // Resolve relations
  const organization = store.resolve.organization(opp?.organizationId)
  const owner = store.resolve.user(opp?.ownerId)
  const state = store.resolve.dealState(opp?.stateId)

  if (isLoading) return <Spinner />
  if (!opp) return <NotFound />

  return (
    <Form
      initialData={opp}
      onSave={(data) => {
        store.entities.opportunities.update(id, (draft) => {
          Object.assign(draft, data)
        })
      }}
    >
      <Field name="name" label="Name" />
      <Field name="amount" label="Amount" type="currency" />

      <ReadOnly label="Account">{organization?.name}</ReadOnly>
      <ReadOnly label="Owner">{owner?.email}</ReadOnly>

      <Select
        name="stateId"
        label="Stage"
        options={store.entities.deal_states.useList().data}
        getLabel={(s) => s.name}
        getValue={(s) => s.id}
      />
    </Form>
  )
}
```

### Creating with Relations

```typescript
function CreateOpportunityForm() {
  const { data: orgs } = store.entities.organizations.useList()
  const { data: users } = store.entities.users.useList()
  const { data: states } = store.entities.deal_states.useList()

  const handleSubmit = (formData) => {
    store.entities.opportunities.insert({
      name: formData.name,
      organizationId: formData.organizationId,
      ownerId: formData.ownerId,
      stateId: formData.stateId,
      amount: formData.amount,
      tenantId: currentTenantId,
    })
  }

  return (
    <Form onSubmit={handleSubmit}>
      <Input name="name" label="Opportunity Name" required />
      <Select name="organizationId" label="Account" options={orgs} required />
      <Select name="ownerId" label="Owner" options={users} required />
      <Select name="stateId" label="Initial Stage" options={states} required />
      <CurrencyInput name="amount" label="Amount" />
    </Form>
  )
}
```

---

## Future: Display Integration

The store will integrate with the [Display System](./04-display-system.md) to provide:

```typescript
// Automatic reference rendering
store.display.opportunity.asReference(opp)
// → { primary: "Acme Deal", secondary: "Negotiation • Acme Corp", badge: { color: "blue" } }

// Column resolution
store.columns.opportunity.resolve('target.firmographics.industry', opp)
// → "Technology"
```

This is described in 04-display-system.md and will be implemented as the display compiler is built.

---

## Summary

| Concept | What It Provides |
|---------|------------------|
| `store.entities.<name>` | Typed hooks for CRUD operations |
| `store.resolve.<name>(id)` | FK → Entity resolution from local collections |
| `store.lookups.build()` | Batch lookup maps for efficient rendering |
| `store.collections.<name>` | Direct collection access for advanced queries |

The store is the single access point for all entity data. Relationships resolve locally because Electric syncs all collections. No network calls for FK lookups.

---

## Related Documents

- [Core Philosophy](./00-core-philosophy.md) - Why local-first
- [Display System](./04-display-system.md) - How entities render in UI
- [Relationship Taxonomy](./03-relationship-taxonomy.md) - Edge types between entities
