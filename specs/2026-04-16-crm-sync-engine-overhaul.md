# CRM Sync Engine Overhaul — Architecture Plan

**Date:** 2026-04-16
**Status:** Draft — pending final review
**Author:** Claude (deep research) + Codex (architectural validation) + Doug (architecture direction)

---

## What We're Building

A provider-agnostic CRM data layer — both the internal domain services and the external sync pipeline — so that Salesforce, HubSpot, and any future CRM share the same architecture. Today's tightly-coupled Salesforce sync becomes one adapter among many.

**Two complementary workstreams:**

1. **Domain layer** (in-place) — Mandatory service layer, generic base classes for CRM entities, EAV baked into the base. This wraps existing code; nothing breaks.

2. **Sync pipeline** (v2, parallel) — New `ICrmPort` interface, subscription-based cursors, canonical models. Runs alongside old SFDC sync behind a feature flag until we cut over.

**Related spec:** [EAV Evolution → Dimension Sets](2026-04-16-eav-dimension-sets.md) — evolving flat EAV into structured dimension sets with temporal support. Designed to compose with this plan without changing the adapter contract.

---

## Why a Full Rebuild

The current SFDC sync was the first external data pipeline built for this product — before Google Drive, Gemini Transcripts, or Gong existed. It works, but it predates every pattern we now consider standard: port interfaces, ProviderRegistry, SyncSubscription, auth strategies, token-client separation, SyncRunRecorder.

The Google/Gong stacks prove those patterns work at production scale. Rebuilding CRM sync means following the same recipe with a well-understood domain, not inventing anything new. The old code stays running behind a flag until the new pipeline is proven.

**What we're copying from the Google/Gong stacks:**
- Token-client layer (thin HTTP clients, one per API surface)
- Port interface (ICrmPort follows ITranscriptPort/IDocumentPort)
- ProviderRegistry for runtime adapter dispatch
- SyncSubscription + cursor for state management
- OAuth2Strategy for token lifecycle
- SyncRunRecorder for audit trails
- BullMQ event-driven processing

**What's new for CRM (beyond what transcripts/documents needed):**
- Multi-entity sync with dependency ordering (graph traversal)
- Bidirectional sync (outbound writes, not just inbound)
- Schema discovery (describe fields, stages, record types, picklists)
- EAV dual-write in the base repository
- Canonical state mapping (stages → our taxonomy)
- CRM object mapping (onboarding-configured)
- Mandatory service layer as API boundary

---

## Architecture Decision Records

Decisions made during this planning phase, grounded in domain knowledge and sales methodology. Each ADR documents the decision, the reasoning, and where it could be revisited.

### ADR-1: Three Canonical CRM Entities

**Decision:** `opportunity`, `account`, `contact` as our canonical entity types.

**Reasoning:** These are the universal CRM primitives. Every CRM (Salesforce, HubSpot, Pipedrive, Close, Dynamics) has equivalents. Other objects (Lead, Campaign, Task, Note) are either provider-specific, not deal-critical, or modeled differently.

**Sales methodology grounding:** MEDDPICC qualifies deals (opportunities) through stakeholders (contacts) at companies (accounts). Challenger Sale teaches/tailors to stakeholders at accounts. Jolt Effect tracks indecision signals on deals. All three frameworks operate on this triad.

**Could revisit when:** We need to model Leads as distinct from Contacts (HubSpot merges them; SFDC separates them). Or when Products/Line Items become critical for deal analysis.

### ADR-2: Six Canonical Stage States

**Decision:** `qualifying → developing → proposing → negotiating → closed_won → closed_lost`

**Reasoning:** These represent the universal pipeline progression that every sales process follows regardless of what they name their stages. A deal is either being validated (qualifying), built (developing), priced (proposing), finalized (negotiating), or terminal (closed). Every CRM's stages map many-to-one into these six.

**Sales methodology grounding:**
- Jolt Effect: stage stalls and regressions are the primary indecision signals. We need ordered canonical states to detect "stuck in developing for 30 days" or "regressed from negotiating to developing."
- MEDDPICC: exit criteria gate on stage transitions. Champion identified → can advance from qualifying. Paper process mapped → can advance from negotiating.
- Pipeline order (`display_order`) is preserved because direction matters — forward progression vs regression is a core analytical signal.

**Could revisit when:** We encounter sales processes that don't follow a linear funnel (e.g., non-sequential evaluation processes, parallel tracks). The canonical states might need a DAG instead of a list.

### ADR-3: Domain-Owned Entity Graph, Not Provider-Supplied

**Decision:** We define the canonical entity relationships. CRM adapters map their objects into our graph. The graph is not inferred from or supplied by the provider.

**Reasoning:** CRM providers represent relationships inconsistently:
- SFDC: explicit junction objects (OpportunityContactRole) with their own fields
- HubSpot: associations API (label-based, no separate object)
- Some orgs: array refs on the primary object, or implicit via FK
- Custom objects: one customer uses `UseCase__c` as their Opportunity, `Opportunity` as their Subsidiary

We can't rely on any provider to tell us how entities relate. We know our model; they tell us how to map their objects to it.

**Sales methodology grounding:** The deal-stakeholder-company triad is universal. How a CRM represents it is an implementation detail.

**Could revisit when:** We encounter a CRM with a fundamentally different entity model (e.g., a graph-native CRM where everything is a node with typed edges). Then we'd need a more flexible mapping layer.

### ADR-4: CRM Object Mapping at Onboarding

**Decision:** When connecting a CRM, orgs map their objects to our canonical entities. Auto-detected for standard setups, manually overridden for custom.

**Reasoning:** Most SFDC orgs use standard objects. Some don't. We met a company that uses:
- `UseCase__c` → their Deal (our `opportunity`)
- `Opportunity` → their Subsidiary (our child `account`)
- `Account` → their Parent Company (our `account`)

We can't assume object names. We must ask. Default mapping covers 95% of orgs; manual mapping handles the rest.

**Could revisit when:** We build auto-discovery that reads the org's actual object usage patterns and suggests mappings based on field shapes and data patterns rather than object names.

### ADR-5: Account Hierarchy via Self-Referencing FK

**Decision:** Accounts have an optional `parentAccountExternalId` for hierarchy. Unlimited depth. Deals attach at any level.

**Reasoning:** Enterprise orgs model company hierarchies differently:
- Amazon → AWS, Marketplace, Whole Foods (subsidiaries)
- Proctor & Gamble → departments within a single entity
- Some orgs: level 1 = corporation, level 2 = subsidiary, level 3 = department

We don't enforce levels or hierarchy semantics. We just know accounts can have parents. Orgs decide what that means. Deals can attach at any level, with optional restrictions (e.g., "deals must be at level 2") enforced via custom rules, not schema constraints.

**Could revisit when:** We need materialized path queries for "give me all deals across Amazon and all subsidiaries." Self-referencing FK requires recursive CTEs. Materialized paths or nested sets might be more performant at scale.

### ADR-6: Associations Separate from Entities

**Decision:** Junction tables (`opportunity_contact`, future `account_contact`) are **associations**, not entities. They have a different sync lifecycle, don't go through `CrmEntityRepository<T>`, and sync as a post-pass after all entities.

**Reasoning:** A junction earns its own table when the association carries **user-driven metadata** — role, isPrimary, engagement level, temporal bounds. A simple FK (Contact.accountId) doesn't need a junction. OpportunityContactRole does because the role itself has meaning.

**Sales methodology grounding:** The stakeholder map (who is champion, who is blocker, who is economic buyer) is metadata ON the relationship between a deal and a contact, not on either entity alone. Challenger Sale's "tailoring" requires knowing each stakeholder's role in THIS deal, not globally.

**Could revisit when:** We encounter a CRM where associations are first-class objects with their own lifecycle (creation events, modification tracking). Then they might warrant entity treatment.

### ADR-7: Canonical State Mapping is Many-to-One

**Decision:** Multiple CRM stages can map to a single canonical state. We preserve both the exact CRM stage and our canonical state.

**Reasoning:** An org with stages `Prospecting → Qualification → Discovery → Needs Analysis → Demo → Proposal → Negotiation → Legal Review → Closed Won → Closed Lost` has 10 stages. Our 6 canonical states still cover it:
- Prospecting, Qualification → `qualifying`
- Discovery, Needs Analysis, Demo → `developing`
- Proposal → `proposing`
- Negotiation, Legal Review → `negotiating`

We display their stage in the UI (it's what they know). We use our canonical state for analytics, AI, and cross-CRM comparison (it's what's universal).

**Could revisit when:** An org needs more granular canonical states, or when AI analysis needs to distinguish between sub-states within a canonical group.

### ADR-8: Single Fields Bag on Canonical Models

**Decision:** Adapters produce `fields: Record<string, unknown>` — one unified bag of all provider-keyed fields. No coreFields/customFields split.

**Reasoning:** The adapter doesn't know about our storage model. It maps CRM fields to canonical properties (typed) and passes everything else through. **A use case splits `{ fields, ...core }` and routes core fields to the entity service (table columns) and the rest to `FieldValueService` (EAV), both in one transaction.** Services stay within their own domain; the use case is the cross-domain write coordinator (see ADR-13 revised for why this moved out of the service layer, and codegen-patterns ADR-003 + ADR-004 for the general rule).

**Could revisit when:** We need the adapter to distinguish between "fields I'm confident about" and "fields I'm just passing through." But that's a confidence/quality concern, not a routing concern.

### ADR-9: Mandatory Service Layer

**Decision:** Presentation calls a domain service. Never a repository. Never a use case for simple reads. No exceptions.

**Reasoning:** The current codebase has repositories, queries, use cases, and sometimes services/facades — 3-4 layers with no consistent rule. This collapses queries and simple use cases INTO the service. One rule for every developer and every AI agent: "find the domain service, add your method there."

**Origin:** Doug's EAV-first architecture (Feb 2026) already established the pattern. The facades built for Opportunity, Activity, Account, Contact ARE the mandatory services. This ADR formalizes what was already working.

**Could revisit when:** We encounter a case where services add overhead without value. But the overhead is near-zero (service delegates to repo for simple reads) and the consistency value is high.

### ADR-10: Fresh Client Layer, Not Extracting

**Decision:** Build new `SalesforceRestClient`, `SalesforceBulkClient`, `SalesforceCdcClient` from scratch. Do NOT extract from the existing 1400-line `SalesforceAdapter`.

**Reasoning:** The existing adapter mixes jsforce library calls, SOQL building, field type normalization, session expiration detection, and HTML entity decoding into one file. The Google stacks prove that thin token-backed clients (one per API surface) + a clean adapter (composes clients) is the right separation.

Fresh build also means we can design for swappable sync methods (polling vs CDC vs webhook) from day one, rather than retrofitting.

**Could revisit when:** Never. The old adapter stays running behind the flag. Once cutover is complete, it's dead code.

### ADR-11: Temporal Junctions for Engagement Tracking

**Decision:** Junction tables support `valid_from`/`valid_to` for tracking relationship changes over time.

**Reasoning:** "Jane was Champion from January to March, then went passive" is the single most important Jolt Effect signal. Without temporal bounds on the opportunity-contact relationship, we can only see current state, not trajectory.

**Sales methodology grounding:**
- Jolt Effect: engagement DROP is the signal, not engagement level. You need history to detect a drop.
- Challenger Sale: knowing who WAS the champion (before they went dark) tells you who to re-engage.
- Stage history: tracking when a deal entered/exited each stage enables pipeline velocity analysis.

**Could revisit when:** Temporal data volume becomes a storage concern. But junction table rows are tiny and the query patterns (current state = `exited_at IS NULL`) are fast.

### ADR-12: ISyncCapabilities as Behavior Buckets

**Decision:** Sync capabilities are `polling | streaming` (inbound) and `single | batch` (outbound). These describe desired behavior, not implementation mechanism.

**Reasoning:** Webhook, CDC, platform events, and aggressive polling all achieve "streaming" — changes arrive near-real-time. The use case doesn't care HOW. An adapter that polls every 500ms is functionally streaming. An adapter that receives webhooks is also streaming. Same interface, different implementation.

**Could revisit when:** We need to model push vs pull semantics differently (e.g., backpressure handling differs between webhook-push and poll-pull). But that's an adapter-internal concern, not a port concern.

---

## Build Strategy: In-Place vs Parallel

| Layer | Strategy | Why |
|-------|----------|-----|
| **Base repository classes** | In-place | Wraps existing repos. Extracts shared code. No behavior change. |
| **Domain services** | In-place | Wraps existing repos+facades. Controllers gradually migrate to calling services. |
| **ICrmPort + canonical models** | Parallel (new files) | New domain types. No conflict with existing code. |
| **Salesforce CRM adapter + clients** | Parallel (fresh build) | New token-client layer following Google pattern. NOT extracting from old adapter. |
| **Sync/write use cases** | Parallel (new files) | Old PollSyncUseCase stays live. New SyncCrmEntitiesUseCase runs behind flag. |
| **Module wiring** | Parallel | New CrmModule. Old IntegrationsModule stays. |
| **Cutover + cleanup** | In-place | Flip flag, delete old code. |

**Why hybrid:** The service layer is additive — you're wrapping things that exist, not replacing them. Every controller that calls a repo today can call the service tomorrow with zero behavior change. The sync pipeline IS a replacement — old poll-sync and new CRM-sync can't both run for the same integration, so they must be flagged.

---

## Architecture: Three Layers

```
Presentation (REST / tRPC / MCP / Event Handlers)
       │
       ▼
   Use Cases (business workflows — compose services)
       │
       ▼
   Domain Services (data operations — CRUD, sync, EAV)
       │
       ▼
   Repositories (pure data access — SQL/Drizzle)
```

**The rule:** Presentation calls a service. Never a repository. Never a use case for simple reads. Full stop.

---

## Layer 1: Base Repository Classes

### `CrmEntityRepository<T>` — Configuration-Driven Upsert

The base repository is a **generic SQL engine**. Concrete repos declare metadata (table, conflict target, update columns) rather than overriding methods. All upsert + EAV machinery is inherited.

```typescript
abstract class CrmEntityRepository<T extends ISyncableEntity> {
  constructor(
    protected readonly db: DrizzleDB,
    protected readonly eavService: EavFieldService,
    protected readonly entityType: FieldEntityType,
  ) {}

  // ── Metadata — concrete class declares these ─────────────
  protected abstract readonly table: PgTable;
  protected abstract readonly conflictTarget: PgColumn[];
  protected abstract readonly conflictUpdateColumns: string[];
  protected abstract fromRecord(record: DbRow): T;

  // ── Shared CRUD (identical across all entities) ──────────
  async findById(id: string): Promise<T | null>;
  async findByExternalId(externalId: string, userId: string): Promise<T | null>;
  async findManyByExternalIds(externalIds: string[], userId: string): Promise<T[]>;
  async findAllByUserId(userId: string): Promise<T[]>;
  async delete(id: string, userId: string): Promise<T | null>;

  // ── Generic upsert with EAV dual-write ───────────────────
  async upsert(userId: string, inputs: UpsertInput[], options?: SyncUpsertOptions): Promise<T[]> {
    return this.db.transaction(async (tx) => {
      // Generic INSERT...ON CONFLICT using declared metadata
      const records = await tx.insert(this.table)
        .values(inputs.map(i => this.toValues(i)))
        .onConflictDoUpdate({
          target: this.conflictTarget,
          set: Object.fromEntries(
            this.conflictUpdateColumns.map(col => [col, sql`excluded.${sql.raw(col)}`])
          ),
        })
        .returning();

      // EAV dual-write — identical for all entity types
      const eavEntries = this.extractEavEntries(records, inputs);
      if (eavEntries.length > 0) {
        await this.eavService.writeBatch(userId, this.entityType, eavEntries, undefined, tx);
      }

      return records.map(r => this.fromRecord(r));
    });
  }
}
```

**Concrete repos are just metadata + entity-specific queries:**

```typescript
class OpportunityRepository extends CrmEntityRepository<Opportunity> {
  protected table = opportunities;
  protected conflictTarget = [opportunities.userId, opportunities.externalId];
  protected conflictUpdateColumns = ['name', 'account_id', 'record_type_id', 'provider_metadata'];
  protected fromRecord = Opportunity.fromRecord;

  // Only entity-specific queries live here
  async findVisibleByUserId(userId): Promise<Opportunity[]>;
  async appendEmailDomain(id, domain): Promise<void>;
  async updateVisibilityByExternalIds(userId, ids, visible): Promise<void>;
}

class ContactRepository extends CrmEntityRepository<Contact> {
  protected table = contacts;
  protected conflictTarget = [contacts.userId, contacts.externalId];
  protected conflictUpdateColumns = ['first_name', 'last_name', 'email', 'account_id', 'provider_metadata'];
  protected fromRecord = Contact.fromRecord;

  async findByEmails(emails, userId): Promise<Contact[]>;
  async findByOpportunityId(opportunityId): Promise<Contact[]>;
}

class AccountRepository extends CrmEntityRepository<Account> {
  protected table = accounts;
  protected conflictTarget = [accounts.userId, accounts.externalId];
  protected conflictUpdateColumns = ['name', 'website', 'provider_metadata'];
  protected fromRecord = Account.fromRecord;
}
```

### Decision Point: Configuration on Repo vs Service

Two valid approaches for where entity-specific upsert config lives:

**Option A (above): Metadata on the repo class.** Repo declares table + conflict columns. Base class uses them generically. Concrete repo is a thin config declaration + entity-specific queries.

**Option B: Service provides config to a fully generic repo.** Repo is a single generic class. Service passes table + conflict spec + values as parameters. Service holds entity knowledge.

Both achieve the goal of eliminating duplicated upsert/EAV code. Option A feels more natural for NestJS DI (one repo class per entity, injectable by token). Option B pushes harder on "repo = pure SQL engine." **Decision deferred to spec phase** — we'll try Option A first and see if it feels clean in practice.

---

## Layer 2: Domain Services

**REVISED 2026-04-18** — the earlier draft introduced `CrmEntityService<T>` that injected `EavFieldService` to perform dual-writes from the service. That violates codegen-patterns ADR-004 (services may not write to repositories outside their own domain, including via a sibling service). EAV dual-write is a cross-domain write; it belongs in a **use case** that composes the entity service and `FieldValueService`. See ADR-13 (revised) in `specs/2026-04-18-adr-13-14-eav-and-patterns.md`.

### Concrete services stay single-domain (for writes)

Each CRM service extends the generated `SyncedEntityService` from codegen, adds entity-specific write operations that only touch its own domain, and may also inject `FieldValueRepository` for merged reads (cross-domain reads are allowed at the service layer — see codegen-patterns ADR-004).

```typescript
class OpportunityService extends SyncedEntityService<OpportunityRepository, Opportunity> {
  constructor(
    repo: OpportunityRepository,
    private readonly fieldValueRepo: FieldValueRepository,   // cross-domain READ — allowed
  ) { super(repo); }

  // Plain reads (typed only) — inherited from base + entity-specific
  async findVisible(userId: string): Promise<Opportunity[]>;
  // Merged reads (typed + EAV bag) — paired methods for autocomplete + concrete return types
  async findByIdWithFields(id: string): Promise<(Opportunity & { fields: Record<string, unknown> }) | null>;
  async listByUserWithFields(userId: string): Promise<(Opportunity & { fields: Record<string, unknown> })[]>;
  // Own-aggregate writes
  async linkContacts(opportunityId: string, contactIds: string[], roles?: string[]): Promise<void>;
  async updateVisibility(userId: string, externalIds: string[], visible: boolean): Promise<void>;
  async appendEmailDomain(id: string, domain: string): Promise<void>;
}

class ContactService extends SyncedEntityService<ContactRepository, Contact> {
  async findByEmails(emails: string[], userId: string): Promise<Contact[]>;
  async findByOpportunity(opportunityId: string): Promise<Contact[]>;
  async findByIdWithFields(id: string): Promise<(Contact & { fields: Record<string, unknown> }) | null>;
}

class AccountService extends SyncedEntityService<AccountRepository, Account> {
  async findOrCreate(userId: string, externalId: string, data: unknown): Promise<Account>;
  async findByIdWithFields(id: string): Promise<(Account & { fields: Record<string, unknown> }) | null>;
}
```

**Two read methods, not one with a flag.** `findById` returns a typed `Opportunity`; `findByIdWithFields` returns `Opportunity & { fields }`. Concrete return types, clean autocomplete, no conditional-type gymnastics. Codegen emits the `WithFields` pair automatically when `eav: true` is set on the entity YAML.

### EAV dual-write lives in use cases

Writes cross domains (`opportunities` + `field_values`), so they require a use case:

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
      if (fields) {
        await this.fields.upsertValues(toEavRows(opp.id, 'opportunity', fields), tx);
      }
      return opp;
    });
  }
}
```

Same shape for `UpdateOpportunityUseCase`. EAV merge on reads (e.g. `FindOpportunityWithFieldsUseCase`) follows the same pattern — the use case reads both services and merges.

**Codegen YAML drives this.** Declaring `eav: true` + `use_cases: { create: { compose: [opportunity, field_value], transactional: true, eav_bag_field: fields } }` makes codegen emit the compound-write use case above. Pairs with upstream PR `pattern-stack/codegen-patterns#52` (`generate.writes` flag).

---

## Layer 3: External Sync Pipeline (v2)

### Client Layer (Fresh Build, Following Google Pattern)

**NOT extracting from the old 1400-line SalesforceAdapter.** Fresh token-client classes following the Google Drive/Docs pattern:

```
SalesforceRestClient     ← thin REST/SOQL client (takes accessToken + instanceUrl)
SalesforceBulkClient     ← Bulk API 2.0 client (for backfill at scale)
SalesforceCdcClient      ← CDC/Platform Events client (future real-time streaming)

HubSpotRestClient        ← CRM API v3 client (fast follow)
HubSpotWebhookClient     ← Webhook receiver (future streaming)
```

Do we need auth clients too? Where is auth handled in other examples? 

Each client is a thin HTTP wrapper. The adapter composes them based on the operation and sync mode.

### `ICrmPort` Interface

```typescript
interface ICrmPort {
  readonly authStrategy: IAuthStrategy;
  readonly syncCapabilities: ISyncCapabilities;

  // Inbound sync
  sync(credentials, entityType, cursor, config): Promise<SyncResult<CanonicalCrmRecord, CrmSyncCursor>>;
  get(credentials, entityType, externalId): Promise<CanonicalCrmRecord | null>;
  backfill(credentials, entityType, filters, options): Promise<SyncResult<CanonicalCrmRecord, CrmSyncCursor>>;

  // Outbound write
  create(credentials, entityType, fields): Promise<{ externalId: string }>;
  update(credentials, entityType, externalId, fields): Promise<void>;
  updateMany(credentials, entityType, records: { externalId: string; fields: Record<string, unknown> }[]): Promise<void>;

  // Schema discovery
  describeEntity(credentials, entityType): Promise<CrmFieldDescriptor[]>;
  describeStages(credentials, pipelineId?): Promise<CanonicalStage[]>;
  describeRecordTypes(credentials, entityType): Promise<CanonicalRecordType[]>;
  describePicklists(credentials, entityType, recordTypeExternalId?): Promise<CrmPicklistValues>;
}

// Provider-agnostic behavior buckets (not implementation methods)
interface ISyncCapabilities {
  inbound: ('polling' | 'streaming')[];
  outbound: ('single' | 'batch')[];
}
```

### CRM Object Mapping (Onboarding-Configured)

The entity relationship graph is **domain-owned**. Adapters don't supply it. At onboarding, orgs map their CRM objects to our canonical entities:

```typescript
// Stored per integration, configured at onboarding
interface CrmObjectMapping {
  opportunity: string;  // usually 'Opportunity', could be 'UseCase__c'
  account: string;      // usually 'Account'
  contact: string;      // usually 'Contact'
}
```

Most orgs use defaults (auto-detected). Orgs with custom object usage map manually: "What object represents your Deals? Your Companies? Your People?"

The adapter receives this mapping and queries the right CRM object for each canonical entity type.

### Entity Relationship Graph (Domain-Owned)

Can/should this leverage Drizzle ORM at all? We're not using it really - which may not even be problematic if codegen is managing relationships.claude/specs/2026-04-16-eav-dimension-sets.md
```typescript
const CRM_ENTITY_GRAPH: EntityGraph = {
  entities: ['account', 'contact', 'opportunity'],
  edges: [
    { from: 'account', to: 'contact', fk: 'accountExternalId' },
    { from: 'account', to: 'opportunity', fk: 'accountExternalId' },
    { from: 'account', to: 'account', fk: 'parentAccountExternalId' },  // self-ref hierarchy
  ],
  associations: ['opportunity_contact'],
};
```

The sync use case traverses this graph via topological sort. Associations sync as a post-pass after all entities. The graph is hardcoded in our domain — adapters don't need to provide it.

Account hierarchy (parent → child → subsidiary) is modeled as self-referencing FK. Orgs decide the levels. Deals attach at any level with configurable restrictions.

### Canonical Models

```typescript
interface CanonicalCrmRecordBase {
  externalId: string;
  lastModifiedAt: Date;
  fields: Record<string, unknown>;        // ALL fields in provider keys — core AND custom
  providerMetadata: Record<string, unknown>;
}

interface CanonicalOpportunity extends CanonicalCrmRecordBase {
  type: 'opportunity';
  name: string;
  stage: string | null;
  amount: number | null;
  closeDate: Date | null;
  isClosed: boolean;
  isWon: boolean;
  ownerExternalId: string | null;
  accountExternalId: string | null;
  recordTypeExternalId: string | null;
}

interface CanonicalContact extends CanonicalCrmRecordBase {
  type: 'contact';
  firstName: string | null;
  lastName: string;
  email: string | null;
  accountExternalId: string | null;
}

interface CanonicalAccount extends CanonicalCrmRecordBase {
  type: 'account';
  name: string;
  website: string | null;
  parentAccountExternalId: string | null;
}

type CanonicalCrmRecord = CanonicalOpportunity | CanonicalContact | CanonicalAccount;
```

**Single `fields` bag.** Core fields go to BOTH entity table columns AND EAV. The service layer handles the dual-write internally. The adapter doesn't need to know about our storage model.

**Entity types:** `opportunity`, `account`, `contact` (keeping existing naming). Junction tables are **associations**, reference entities are **reference data** — see below.

### Reference Data: Pipelines & Stages

Stages are a **first-class reference entity** with canonical state mapping and ordered pipelines. Not synced via `adapter.sync()` — fetched via `adapter.describeStages()` during schema sync.

```typescript
// Canonical stage states — ordered, immutable, always present
const CanonicalStageState = {
  Qualifying: 'qualifying',       // is the deal real?
  Developing: 'developing',       // building the case
  Proposing: 'proposing',         // commercial terms in play
  Negotiating: 'negotiating',     // terms being finalized
  ClosedWon: 'closed_won',
  ClosedLost: 'closed_lost',
} as const;

interface CanonicalStage {
  externalId: string;
  name: string;                              // their stage name (preserved exactly)
  canonicalState: CanonicalStageState;       // our grounded state (many-to-one mapping)
  pipelineExternalId: string;
  displayOrder: number;                      // pipeline sequence — order matters
  isClosed: boolean;
  isWon: boolean;
  probability: number | null;
}

interface CanonicalPipeline {
  externalId: string;
  name: string;
  isDefault: boolean;
  displayOrder: number;
}
```

**Many-to-one mapping:** Their 10 stages collapse into our 6 canonical states. We preserve BOTH — their exact stage (displayed in UI) and our canonical state (used for analytics, AI, cross-CRM comparison).

**Order is preserved.** `displayOrder` defines forward progression. Stage 7 → stage 3 is regression — that's a signal for the AI pipeline (Jolt Effect: stage regression = indecision).

**Data model:**

```
pipelines:    id, name, external_id, provider, user_id, is_default, display_order
stages:       id, pipeline_id (FK), name, external_id, canonical_state, display_order, is_closed, is_won, probability

opportunity_stage_history:    ← temporal junction (tracks when opp entered/exited each stage)
  id, opportunity_id (FK), stage_id (FK), entered_at, exited_at (null = current)
```

`opportunity.stateOfDeal` (AI narrative) and `opportunity.stage` (pipeline position) coexist — one is prose, the other is structure.

**Canonical state mapping happens at onboarding.** We auto-suggest based on stage name + order + is_closed/is_won. Orgs can override. Mapping is stored on the stage record.

### Associations (Junction Tables)

Associations are NOT in the `CrmEntityType` enum. They're a separate concern — junctions that carry **user-driven metadata** on the relationship itself.

```typescript
type CrmAssociationType = 'opportunity_contact';  // future: 'account_contact', etc.

interface CanonicalAssociation {
  externalId: string | null;
  sourceExternalId: string;     // e.g., opportunityExternalId
  targetExternalId: string;     // e.g., contactExternalId
  metadata: Record<string, unknown>;  // role, isPrimary, etc.
}
```

Associations sync as a post-pass after all entities exist (both sides of the FK must be resolved). Each CRM represents relationships differently:
- SFDC: OpportunityContactRole (junction object with its own fields)
- HubSpot: Associations API (label-based, no separate object)
- Others: array refs on the primary object, or implicit via FK

Our model is M-M junction tables. The adapter maps however the CRM represents it to `CanonicalAssociation`. The codegen junction pattern generates the infrastructure.

**When does a junction earn its own table vs a direct FK?**
- Direct FK: simple parent-child (Contact.accountId → Account) — no metadata on the relationship
- Junction table: the association carries user-driven options (role, isPrimary, engagement_level, temporal bounds)

### Sync Orchestration

```
SyncCrmEntitiesUseCase (workflow)
  │
  │  topological sort of CRM_ENTITY_GRAPH:
  │
  ├── adapter.sync(credentials, 'account', cursor.account)
  │   └── accountService.upsertFromSync(userId, canonicalAccounts)
  │       (self-FK pass: resolve parentAccountExternalId)
  │
  ├── adapter.sync(credentials, 'contact', cursor.contact)
  │   └── contactService.upsertFromSync(userId, canonicalContacts)
  │       (FK resolution: accountExternalId → accountId)
  │
  ├── adapter.sync(credentials, 'opportunity', cursor.opportunity)
  │   └── opportunityService.upsertFromSync(userId, canonicalOpportunities)
  │       (FK resolution: accountExternalId, recordTypeExternalId)
  │
  └── adapter.syncAssociations(credentials, 'opportunity_contact', cursor.opportunity_contact)
      └── opportunityService.linkContacts(...)
```

One `SyncSubscription` per CRM integration. Compound cursor with per-entity + per-association state. Use case accepts graph traversal rules and syncs accordingly.

### Loopback Prevention

Hybrid approach: Record outbound fingerprint `{entityType, externalId, normalized field payload, timestamp}` in Redis with short TTL. On inbound, skip only when fingerprint matches. Fall back to field diff when no fingerprint. Use `LastModifiedById` (SFDC) as additional signal.

---

## Implementation Stacks

I kind of want to rebuild this entirely on the side. Would it be bad to build it by Entity vs layer as a side-piece for now? 

### Stack 1: `crm-domain-layer` (in-place, foundational)

**Branch 1: `1-base-repository`**
- Abstract `CrmEntityRepository<T>` with configuration-driven upsert + EAV dual-write
- Migrate `OpportunityRepository`, `AccountRepository`, `ContactRepository` to extend it
- Remove duplicated EAV calls and Salesforce key map imports from concrete repos
- Tests: verify existing behavior preserved

**Branch 2: `2-domain-services`**
- Abstract `CrmEntityService<T>` with shared reads + EAV merge
- Concrete `OpportunityService`, `AccountService`, `ContactService`
- Formalize existing facades as the mandatory services
- Wire into modules, begin migrating controllers to call services
- Tests: service-level tests

### Stack 2: `crm-sync-engine` (v2, parallel, fresh build)

**Branch 1: `1-crm-port-models`**
- `ICrmPort` interface, `ISyncCapabilities`, `CrmEntityType`, `CrmSyncCursor`
- Canonical models: `CanonicalOpportunity`, `CanonicalContact`, `CanonicalAccount`
- Association model: `CanonicalAssociation`, `CrmAssociationType`
- Entity relationship graph definition
- `CrmObjectMapping` type (onboarding-configured object mapping)
- `ADAPTER_DOMAINS` entries for `salesforce-crm`, `hubspot-crm`

**Branch 2: `2-salesforce-clients`**
- `SalesforceRestClient` — thin REST/SOQL HTTP client (token-backed, following Google pattern)
- `SalesforceBulkClient` — Bulk API 2.0 for backfill
- Fresh build, not extracting from old adapter
- Tests: client-level tests against mock responses

**Branch 3: `3-salesforce-crm-adapter`**
- `SalesforceCrmAdapter` implements `ICrmPort`
- Uses `SalesforceRestClient` for sync/get/update, `SalesforceBulkClient` for backfill
- CRM object mapping support (default + custom object names)
- Field mapping + type coercion — all adapter-internal
- Auth strategy wiring (reuse OAuth2Strategy + existing SalesforceOAuthService)

**Branch 4: `4-sync-usecase`**
- `SyncCrmEntitiesUseCase` — graph-based orchestrator
- Topological sort of entity graph, association post-pass
- FK resolution (parameterized, not global config)
- Compound cursor management via SyncSubscription
- SyncRunRecorder integration

**Branch 5: `5-write-usecase`**
- `WriteCrmFieldUseCase` — outbound handler (create, update, updateMany)
- Hybrid loopback prevention (Redis fingerprint + diff fallback)

**Branch 6: `6-schema-sync`**
- `SyncCrmSchemaUseCase` — field definitions, record types, stages, picklists
- Provider column on FieldDefinition (schema migration)

**Branch 7: `7-module-wiring`**
- `CrmModule` with `CRM_PORT_REGISTRY`
- Event handlers, subscription auto-creation
- Feature flag: `CRM_SYNC_V2`

**Branch 8: `8-cutover`**
- Migrate cursors from `integration.metadata` to subscriptions
- Flip flag, route all CRM sync through v2
- Deprecation markers on old use cases

### Stack 3: `hubspot-adapter` (fast follow)

**Branch 1: `1-hubspot-oauth`** — OAuth2, scope management, connection setup
**Branch 2: `2-hubspot-clients`** — `HubSpotRestClient` (CRM API v3)
**Branch 3: `3-hubspot-crm-adapter`** — implements ICrmPort (Company→Account, Deal→Opportunity, associations→junctions)
**Branch 4: `4-hubspot-wiring`** — Registry registration, subscription auto-create, onboarding object mapping

---

## Codex Review — Key Corrections Incorporated

1. **Keep `opportunity` naming** — don't rename to `deal` internally.
2. **Hybrid loopback** — outbound fingerprint + diff fallback, not blind timestamp window.
3. **`FieldDefinition.provider`** — real schema identity change, not cosmetic. Needs migration.
4. **Distinct backfill mode** — `backfill()` method on ICrmPort alongside `sync()`.
5. **Single `fields` bag** — core fields go to BOTH entity table and EAV.
6. **Single ICrmPort for v1** — split into narrow interfaces later if needed.

---

## Migration Path

```
Phase 1: Build domain layer (Stack 1) ← in-place, safe, immediate value
Phase 2: Build sync engine (Stack 2) ← parallel, behind flag, fresh clients
Phase 3: Cutover ← flip flag, verify, delete old code
Phase 4: HubSpot (Stack 3) ← slots into existing architecture
```

Each phase ships independently. Phase 1 has value even without Phase 2 (cleaner code, mandatory service boundary). Phase 2 runs behind a flag with zero risk to production. Phase 3 is a one-line flag flip. Phase 4 is a natural extension.
