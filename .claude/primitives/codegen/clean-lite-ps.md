# Codegen Reference: Clean-Lite-PS

**Package:** `@pattern-stack/codegen` v0.2.0
**Source:** `/Users/dug/Projects/sandbox/codegen-patterns`
**Pipeline:** `clean-lite-ps` (selected in `codegen.config.yaml`)

## Entity YAML Schema

Entity definitions live in `entities/<name>.yaml`. Top-level keys:

```yaml
entity:
  name: opportunity              # REQUIRED, snake_case
  plural: opportunities          # REQUIRED, snake_case
  table: opportunities           # REQUIRED, snake_case
  family: synced                 # OPTIONAL: base | synced | activity | knowledge | metadata
  expose: [repository, rest, trpc]  # OPTIONAL, what to generate

# Top-level flags (PR #52 / #53 / #55)
eav: true                        # OPTIONAL: emit paired reads + transactional compound-write
                                 #           use cases that route { fields, ...core } through
                                 #           FieldValueService.upsertFieldsTransactional
eav_value_table: true            # OPTIONAL: THIS entity is the EAV value table. Emits
                                 #           upsertCurrentValues + upsertFieldsTransactional
                                 #           + findMergedByEntity directly into the service.
eav_definition_table: field_definition  # REQUIRED when eav_value_table: true; singular entity name

generate:
  writes: true                   # OPTIONAL (default true): emit POST/PATCH/DELETE + create/update/delete use cases
                                 # Set false for internal-only entities (schema-sync stages, etc.)

fields:
  name:
    type: string                 # REQUIRED: string | integer | decimal | boolean | uuid |
                                 #   date | datetime | json | entity_ref | string_array | enum
    required: true               # on CREATE
    nullable: false              # DB column allows NULL
    max_length: 255
    index: true
    unique: false
    foreign_key: accounts.id     # FK reference
    default: "USD"
    # Enum-specific:
    choices: [open, closed]      # or choices_from: "path.yaml"
    # entity_ref-specific:
    allowed_types: [contact]
    # UI metadata:
    ui_label: "Opportunity Name"
    ui_type: text                # text|textarea|number|money|percentage|email|url|date|...
    ui_importance: primary       # primary|secondary|tertiary
    ui_group: "Deal Info"
    ui_sortable: true
    ui_filterable: true

relationships:
  account:
    type: belongs_to             # belongs_to | has_many | has_one
    target: account
    foreign_key: account_id
  contacts:
    type: has_many
    target: contact
    through: opportunity_contacts   # junction table for transitive queries

behaviors:                       # Cross-cutting concerns
  - timestamps                   # adds created_at, updated_at (auto-managed)
  - soft_delete                  # adds deleted_at, filtered from queries
  - user_tracking                # adds created_by, updated_by (FK to users)
  - external_id_tracking         # adds external_id, provider, provider_metadata

queries:                         # Declarative query methods
  - by: [user_id]               # → findByUserId(userId): Promise<Entity[]>
  - by: [email]
    unique: true                 # → findByEmail(email): Promise<Entity | null>
  - by: [account_id]
    order: created_at desc       # → findByAccountId(accountId): Promise<Entity[]>
  - by: [user_id, account_id]   # → findByUserIdAndAccountId(...): Promise<Entity[]>
  - by: [opportunity_id]
    via: opportunity_contact_link  # query through junction table
  - by: [opportunity_id]
    select: [email]
    via: opportunity_contact_link  # → findEmailsByOpportunityId(...)

events:
  - name: opportunity_created
    queue: domain-events
    body:
      opportunity_id: uuid
      account_id: uuid
    generate_handler: true

sync:
  electric: true
  providers:
    salesforce:
      remote_entity: Opportunity
      direction: bidirectional
      cdc: true
      field_mapping:
        name: Name
        amount: Amount
```

**Validation rules:**
- `required: true` + `nullable: true` is INVALID
- `enum` requires `choices` or `choices_from` (mutually exclusive)
- `entity_ref` requires `allowed_types`
- `min_length`/`max_length` only valid on `string`
- `min`/`max` only valid on `integer`/`decimal`
- `measure: true` requires `analytics_aggregation`

## Relationship YAML Schema

First-class junction tables live in `entities/relationships/<name>.yaml`:

```yaml
relationship:
  name: person_opportunity_role    # REQUIRED, snake_case
  table: person_opportunity_roles  # OPTIONAL, defaults to {name}s
  from: contact                    # REQUIRED, "subject" entity
  to: opportunity                  # REQUIRED, "object" entity
  types:                           # OPTIONAL, generates type enum column
    - champion
    - blocker
    - decision_maker
    - influencer
    - evaluator
    - coach
  temporal: true                   # adds valid_from, valid_to, is_current
  sourced: true                    # adds source enum, confidence decimal

fields:                            # Additional junction-specific fields
  engagement_level:
    type: enum
    choices: [active, passive, ghosting, unknown]
  sentiment:
    type: enum
    choices: [supportive, neutral, resistant, unknown]

queries:
  - by: [contact_id]
  - by: [opportunity_id, type]
```

**Auto-generated columns:** id, created_at, updated_at, both FK columns.
**Self-referential** (from === to): types must use object form with `inverse`/`bidirectional`/`directed`.

## Generated Files (per entity)

| File | Purpose |
|------|---------|
| `<entity>.entity.ts` | Drizzle pgTable + `InferSelectModel` type + relations |
| `<entity>.repository.ts` | Extends family base + declarative query methods |
| `<entity>.service.ts` | Extends family base + `WithAnalytics` mixin |
| `<entity>.controller.ts` | GET routes via use cases (write routes = TODO) |
| `<entity>.module.ts` | NestJS wiring |
| `index.ts` | Barrel export |
| `dto/create-<entity>.dto.ts` | Zod create schema |
| `dto/update-<entity>.dto.ts` | `CreateSchema.partial()` |
| `dto/<entity>-output.dto.ts` | Zod output schema |
| `use-cases/find-by-id.ts` | `service.findById()` |
| `use-cases/list.ts` | `service.list()` |
| `use-cases/declarative-queries.ts` | One class per `queries:` entry (if present) |

## Family Base Class Methods

### All families (from BaseRepository / BaseService)
`findById`, `findByIds`, `list` (with where/limit/offset/orderBy), `count`, `exists`, `create`, `update`, `delete`, `upsertMany`

Service adds lifecycle event emission: `{entity}.created`, `{entity}.updated`, `{entity}.deleted`, `{entity}.field_changed`.

### Synced (`family: synced`)
Repository adds: `findByExternalId`, `findManyByExternalIds`, `findAllByUserId`, `syncUpsert` (stub — override), `findVisibleByUserId` (stub — override)
Service adds: pass-through for all synced repo methods

### Activity (`family: activity`)
Repository adds: `findByDateRange`, `findByUserId`, `findByOpportunityId`, `findRecentByOpportunityId`
Service adds: `findByDateRange`, `findByUser`, `findByOpportunity`, `findRecent`

### Knowledge (`family: knowledge`)
Repository adds: `semanticSearch`, `findPendingByOpportunityId`, `updateStatus`, `updateStatusBatch` (stubs)

### Metadata (`family: metadata`)
Repository adds: `upsertMany` (with onConflictDoUpdate), `findByEntityIdAndType`, `listByEntityId`, `listHistoryByEntityId`
Service adds: `findByEntityIdAndType`, `listByEntity`, `listHistory`, `upsertValues`

## Subsystems (Protocol → Backend → Factory)

| Subsystem | Protocol (Interface) | Token | Backends |
|-----------|---------------------|-------|----------|
| Events | `IEventBus` — publish, publishMany, subscribe | `EVENT_BUS` | drizzle, memory, redis |
| Jobs | `IJobQueue` — enqueue, process, schedule, cancel | `JOB_QUEUE` | drizzle, memory, redis, bullmq |
| Cache | `ICacheService` — get, set, delete, getOrSet | `CACHE` | drizzle, memory |
| Storage | `IStorageService` — upload, download, getUrl | `STORAGE` | local, memory |
| Analytics | `IAnalyticsQuery` | `ANALYTICS_QUERY` | cube, noop |

All use `DynamicModule.forRoot({ backend })` with `global: true`.

## CRM Sync Spec ↔ Codegen Mapping

The CRM sync spec's architecture maps onto codegen as follows:

| CRM Sync Spec Concept | Codegen Equivalent |
|----------------------|-------------------|
| `CrmEntityRepository<T>` | Extends `SyncedEntityRepository` + adds EAV dual-write |
| `CrmEntityService<T>` | Extends `SyncedEntityService` + adds EAV merge on reads |
| `external_id`, `provider`, `provider_metadata` | `external_id_tracking` behavior |
| `ICrmPort` interface | Hexagonal port (hand-written, not generated) |
| Entity graph + topological sort | Hand-written sync orchestration use case |
| Canonical models | Zod DTOs |
| Association junctions (opportunity_contact) | Relationship YAML definitions |
| Stage/Pipeline reference data | Separate entities with `base` family |

**Build order:** Define entity YAML → `just gen` → customize service (add EAV dual-write) → write ICrmPort + adapter → write sync use cases.
