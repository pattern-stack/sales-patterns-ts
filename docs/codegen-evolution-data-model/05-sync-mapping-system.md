# Sync & Mapping System

> **Status:** Living Document
> **Owner:** Data Architecture
> **Last Updated:** 2025-04-16

---

## Overview

The sync & mapping system bridges the canonical data model (Person, Organization, Opportunity, Engagement) with external CRM systems (Salesforce, HubSpot, etc.). It is the architectural keystone that makes "model reality, not tools" work.

```
┌─────────────────────────────────────────────────────────────────┐
│                    CANONICAL MODEL                               │
│  Person, Organization, Opportunity, Engagement                   │
│  (Rich, temporal, relationship-first)                            │
└──────────────────────────┬──────────────────────────────────────┘
                           │
                    ┌──────┴──────┐
                    │   MAPPING   │
                    │    LAYER    │
                    └──────┬──────┘
                           │
        ┌──────────────────┼──────────────────┐
        ▼                  ▼                  ▼
┌───────────────┐  ┌───────────────┐  ┌───────────────┐
│  Salesforce   │  │    HubSpot    │  │    Future     │
│  Provider     │  │   Provider    │  │   Provider    │
└───────────────┘  └───────────────┘  └───────────────┘
```

---

## Design Principles

1. **We never modify their CRM directly** — we propose changes, the user approves
2. **Mapping is configuration, not code** — YAML definitions per provider per tenant
3. **External IDs are dimensions** — attached via `external_ids` dimension set, not inline fields
4. **Conflicts are resolved by user decision** — not automation
5. **Onboarding configures mapping, not schema** — users describe their reality, we configure the bridge

---

## Hexagonal Port: CRM Sync

The sync system is a hexagonal port with provider-specific adapters.

```
┌─────────────────────────────────────────────────────────────┐
│  Use Cases                                                   │
│  UpsertFromSync, SyncCalendarMeetings, HandleCdcEvent, etc. │
└───────────────────────┬─────────────────────────────────────┘
                        │ calls
                        ▼
┌─────────────────────────────────────────────────────────────┐
│  CRM Sync Port (interface)                                   │
│                                                              │
│  fetchEntities(type, since): CrmRecord[]                     │
│  pushProposal(type, id, changes): PushResult                 │
│  subscribeChanges(type, callback): Subscription              │
│  resolveConflict(local, remote): ConflictResolution          │
└───────────────────────┬─────────────────────────────────────┘
                        │ implemented by
          ┌─────────────┼─────────────────┐
          ▼             ▼                 ▼
┌──────────────┐ ┌──────────────┐ ┌──────────────┐
│  Salesforce  │ │   HubSpot    │ │   Dynamics   │
│   Adapter    │ │   Adapter    │ │   Adapter    │
└──────────────┘ └──────────────┘ └──────────────┘
```

### Port Interface

```typescript
interface CrmSyncPort {
  // Inbound: pull records from CRM
  fetchEntities(params: {
    entityType: CrmEntityType;
    since?: Date;
    fields?: string[];
  }): AsyncIterable<CrmRecord>;

  // Outbound: propose changes to CRM (user must approve)
  pushProposal(params: {
    entityType: CrmEntityType;
    externalId: string;
    changes: Record<string, unknown>;
  }): Promise<PushResult>;

  // Real-time: subscribe to CRM changes (CDC, webhooks)
  subscribeChanges(params: {
    entityType: CrmEntityType;
    callback: (event: CrmChangeEvent) => Promise<void>;
  }): Promise<CrmSubscription>;

  // Auth: connection lifecycle
  connect(credentials: OAuthCredentials): Promise<void>;
  disconnect(): Promise<void>;
  isConnected(): boolean;
}
```

---

## Entity Mapping

### Mapping Configuration

Each tenant has a mapping configuration per CRM connection. This is stored as tenant configuration and loaded at sync time.

```yaml
# Example: Salesforce mapping for tenant "acme"
mapping:
  provider: salesforce
  tenant_id: tenant-uuid

  entities:
    person:
      crm_object: Contact
      field_map:
        email: Email
        first_name: FirstName
        last_name: LastName
      sync_direction: bidirectional
      identity_field: Email        # How we match records
      conflict_resolution: crm_wins # or: local_wins, manual

    organization:
      crm_object: Account
      field_map:
        name: Name
        domain: Website
      sync_direction: bidirectional
      identity_field: Name

    opportunity:
      crm_object: Opportunity
      field_map:
        name: Name
        amount: Amount
        expected_close_date: CloseDate
      sync_direction: bidirectional
      stage_map:                   # Maps our DealStates to CRM stages
        prospecting: Prospecting
        qualification: Qualification
        negotiation: Negotiation/Review
        closed_won: Closed Won
        closed_lost: Closed Lost

    engagement:
      crm_object: Task            # Or Event, depending on type
      type_map:
        meeting: Event
        call: Task
        email: null               # Don't sync emails to SFDC Tasks
      sync_direction: inbound_only
```

### Dimension: External IDs

External IDs attach to any entity via the `external_ids` dimension set:

```yaml
dimension_set:
  name: external_ids
  applies_to: [person, organization, opportunity, engagement]
  cardinality: many  # Entity can sync to multiple CRMs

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
    sync_status:
      type: enum
      values: [synced, pending, conflict, error]

  junction_fields:
    is_primary:
      type: boolean
      default: true
```

This keeps sync concerns entirely out of core entities. A Person doesn't know or care whether it has a Salesforce Contact ID — that's a dimension.

---

## Sync Flows

### Inbound (CRM → Canonical)

```
CRM Provider  →  Adapter  →  CrmRecord  →  Mapper  →  UpsertFromSync Use Case
                                                              │
                                            ┌─────────────────┼──────────┐
                                            ▼                 ▼          ▼
                                      Create Entity    Update Entity   Skip
                                      + external_id    + external_id   (no changes)
```

1. Adapter fetches CRM records (polling or CDC webhook)
2. Mapper transforms CRM fields to canonical fields using mapping config
3. UpsertFromSync use case applies the change:
   - Lookup by external_id dimension → found? update : create
   - Attach/update external_id dimension
   - Record sync timestamp

### Outbound (Canonical → CRM)

```
User approves  →  ApplyProposal Use Case  →  Mapper  →  Adapter  →  CRM Provider
     ↑                                                                     │
     │                                                                     ▼
Proposal Queue  ←──────────────────────────────────────────────  Confirm/Reject
```

1. AI or user creates a change proposal (e.g., update opportunity stage)
2. Proposal is queued for user approval
3. On approval, Mapper transforms canonical fields to CRM fields
4. Adapter pushes to CRM
5. Success → mark external_id as synced
6. Failure → mark as error, surface to user

### Conflict Resolution

When both sides change the same field:

| Strategy | Behavior |
|----------|----------|
| `crm_wins` | CRM value overwrites local. Default for inbound-heavy fields. |
| `local_wins` | Local value preserved. CRM update is discarded. |
| `manual` | User is prompted to choose. Default for important fields. |
| `latest_wins` | Whichever change is newer wins. Requires reliable timestamps. |

Conflict strategy is configurable per field in the mapping config.

---

## Sync Infrastructure Entities

These entities track sync state and are in the **infrastructure** family:

| Entity | Purpose |
|--------|---------|
| **Integration** | OAuth connection per provider per tenant. Token management, connection status. |
| **SyncJob** | Tracks a sync operation: total/processed/error counts, start/end time. |
| **SyncRun** | Per-run tracking for the hexagonal sync engine. Links to integration + job. |
| **SyncSubscription** | CDC/webhook subscription config. Which entity types, which events, callback URLs. |

---

## Onboarding as Configuration

During onboarding, we ask users about their sales reality. Their answers configure the mapping, not the schema:

1. **"Which CRM do you use?"** → selects provider adapter
2. **"How do you organize your accounts?"** → configures organization hierarchy mapping
3. **"What does an 'opportunity' mean to you?"** → configures opportunity mapping pattern
4. **"What are your deal stages?"** → populates DealState entities + stage_map
5. **"Which fields matter most?"** → configures field_map priorities and conflict resolution

The canonical model stays the same. Only the mapping layer changes per tenant.

---

## Related Documents

- [Core Philosophy](./00-core-philosophy.md) - Why canonical model over CRM-first
- [Entity Definitions](./01-entity-definitions.md) - Core entity specs
- [Dimension Sets](./02-dimension-sets.md) - How external_ids attach
- [Relationship Taxonomy](./03-relationship-taxonomy.md) - Edge types between entities
