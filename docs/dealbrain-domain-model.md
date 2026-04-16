# Dealbrain Domain Model

## Entity Relationship Diagram

```mermaid
erDiagram
    Organization ||--o{ User : has
    Organization ||--o{ Account : has
    Organization ||--o{ Opportunity : has
    Organization ||--o{ Contact : has

    User ||--o{ Opportunity : owns
    User ||--o{ Account : owns
    User ||--o{ Contact : owns
    User ||--o{ Integration : connects
    User ||--o{ Meeting : has
    User ||--o{ Transcript : has
    User ||--o{ Email : has
    User ||--o{ Artifact : creates
    User ||--o{ FieldDefinition : configures
    User ||--o{ SavedView : saves
    User ||--o| CommunicationProfile : has
    User ||--o{ ActionItem : owns
    User ||--o{ SyncJob : triggers
    User ||--o{ SyncCdcEvent : receives

    Account ||--o{ Opportunity : has
    Account ||--o{ Contact : has

    Opportunity ||--o{ Artifact : sources
    Opportunity ||--o{ Activity : logs
    Opportunity ||--o{ ActionItem : has
    Opportunity ||--o{ OpportunityUpdate : proposes
    Opportunity ||--o{ UpdateGenerationBatch : generates
    Opportunity ||--o{ FieldValue : stores
    Opportunity }o--o{ Contact : links
    Opportunity }o--o{ Meeting : links
    Opportunity ||--o{ SlackChannelMapping : maps
    Opportunity ||--o{ NotionPageMapping : maps
    Opportunity o|--|| RecordType : typed_by

    Artifact ||--o{ Fact : extracts
    Artifact ||--o{ ArtifactContentChunk : chunks
    Artifact }o--o{ ActionItem : sources

    Fact }o--o{ FactEntity : identifies
    OpportunityUpdate }o--o{ Fact : cites

    FieldDefinition ||--o{ FieldValue : defines
    FieldDefinition ||--o{ OpportunityUpdate : targets

    Integration ||--o{ Meeting : syncs
    Integration ||--o{ SyncJob : runs
    Integration ||--o{ SyncCdcEvent : captures

    Meeting ||--o| Transcript : has
```

## Entity Families

### Synced (CRM-synced with external providers)

Entities that bidirectionally sync with external CRM systems (Salesforce, HubSpot). They track external IDs, support upsert-from-provider, and have user-scoped visibility rules.

| Entity | Table | External ID | Sync Direction | Notes |
|--------|-------|-------------|----------------|-------|
| **Opportunity** | opportunities | Yes (SFDC) | Bidirectional + CDC | Core entity. Visibility filtering. Email domains. State-of-deal. |
| **Account** | accounts | Yes (SFDC) | Bidirectional + CDC | Company records. Parent of opportunities + contacts. |
| **Contact** | contacts | Yes (SFDC) | Bidirectional + CDC | People records. Linked to accounts + opportunities via junction. |
| **RecordType** | record_types | Yes (SFDC) | Inbound only | SFDC record type definitions with visible/required field config. |

**Shared patterns:** `externalId`, `providerMetadata`, `userId` scoping, `UNIQUE(userId, externalId)`, upsert-from-sync.

### Activity (Time-ordered events)

Entities representing things that happened. Ingested from integrations. Upsert-only (idempotent by external event ID). Queries dominated by time ranges and opportunity/user association.

| Entity | Table | Source | Time Field | Notes |
|--------|-------|--------|------------|-------|
| **Meeting** | meetings | Google Calendar | startTime/endTime | Calendar events with attendees. Linked to opportunities via junction. |
| **Email** | emails | Gmail | occurredAt | Encrypted body. Thread tracking. Direction (inbound/outbound). |
| **Transcript** | transcripts | Granola, Gong | occurredAt | Meeting transcripts with segments, sections, summary. Enrichment pipeline. |
| **Activity** | activities | System-generated | occurredAt | Temporal log entry. Polymorphic subject (email, meeting, artifact, etc). |
| **ActionItem** | action_items | AI-extracted | dueDate | Tasks extracted from artifacts. Owner + creator. Soft delete. |

**Shared patterns:** `userId` scoping, `occurredAt`/time fields, `findByDateRange`, `findByOpportunityId`, `findRecentByOpportunityId`.

### Knowledge (Extracted/processed content)

Entities produced through processing pipelines. They have status state machines (pending → processing → completed → failed), semantic search via pgvector embeddings, batch operations, and soft delete with expiry.

| Entity | Table | Pipeline | Search | Notes |
|--------|-------|----------|--------|-------|
| **Artifact** | artifacts | 4-status pipeline | Content hash dedup | Source content (brain dumps, emails, transcripts, files). Encrypted content. |
| **ArtifactContentChunk** | artifact_content_chunks | Chunking + embedding | vector[1536] | Semantic search chunks for RAG. |
| **Fact** | facts | Extraction from artifacts | vector[1536] | Individual factual statements with confidence + temporal metadata. |
| **FactEntity** | fact_entities | Entity extraction | By name/type | Named entities (people, companies, products) extracted from facts. |
| **OpportunityUpdate** | opportunity_updates | AI-generated proposals | N/A | Proposed field value changes with status lifecycle (pending → approved/rejected). |
| **UpdateGenerationBatch** | update_generation_batches | Batch orchestration | N/A | Tracks batch generation progress across multiple fields. |

**Shared patterns:** `processingStatus`, `findByOpportunityId`, batch status updates, `softDelete`/`expiresAt`.

### Metadata (Configuration and EAV)

Entities representing user configuration, dynamic field schemas, and entity-polymorphic values. EAV pattern with `entityType + entityId` composite keys.

| Entity | Table | Polymorphic | Notes |
|--------|-------|-------------|-------|
| **FieldDefinition** | field_definitions | entityType (opportunity, account, contact) | CRM field schema. AI-generated descriptions. Semantic queries + embeddings for fact matching. |
| **FieldValue** | field_values | entityType + entityId | EAV values. Sparse columns (valueText, valueNumber, valueDate, valueBoolean). |
| **FieldValueHistory** | field_values_history | entityType + entityId | Historical field values linked to opportunity updates. |
| **SavedView** | saved_views | entityType | User-configured table views with column/filter/sort config. |
| **CommunicationProfile** | communication_profiles | N/A | Per-user email + meeting tone profiles and templates. 1:1 with User. |

**Shared patterns:** `userId` scoping, `entityType` filtering, `findByEntityIdAndType`, config-driven.

### Infrastructure (Integration + sync machinery)

| Entity | Table | Family | Notes |
|--------|-------|--------|-------|
| **Organization** | organizations | base | Multi-tenant root. WorkOS ID. |
| **User** | users | base | Auth via WorkOS. Onboarding state. Sales process report. |
| **Integration** | integrations | base | OAuth connections per provider per user. Token management. |
| **SyncJob** | sync_jobs | base | Sync progress tracking (total/processed/error counts). |
| **SyncCdcEvent** | sync_cdc_events | base | Salesforce CDC events (change data capture). |
| **SyncRun** | sync_runs | base | Per-run tracking for the hexagonal sync engine (Gong stack). |
| **SyncSubscription** | sync_subscriptions | base | Subscription config for the hexagonal sync engine. |
| **WebResearch** | web_research | base | Cached Exa web research results with TTL. |
| **SlackChannelMapping** | slack_channel_mappings | base | Slack channel → Opportunity mapping. |
| **NotionPageMapping** | notion_page_mappings | base | Notion page → Opportunity mapping with sync timestamps. |

### Junction Tables

| Table | Links | Extra Fields |
|-------|-------|-------------|
| **opportunity_contacts** | Opportunity ↔ Contact | role, isPrimary, externalId |
| **opportunity_meetings** | Opportunity ↔ Meeting | (none) |
| **fact_entity_links** | Fact ↔ FactEntity | (none) |
| **opportunity_update_facts** | OpportunityUpdate ↔ Fact | (none) |
| **action_item_artifacts** | ActionItem ↔ Artifact | (none) |

## Integration Map

```mermaid
graph LR
    subgraph External
        SFDC[Salesforce]
        GOOG[Google<br/>Gmail + Calendar + Drive]
        GRAN[Granola]
        GONG[Gong]
        SLACK[Slack]
        NOTION[Notion]
        EXA[Exa<br/>Web Research]
    end

    subgraph LLM
        CLAUDE[Anthropic<br/>Claude]
        OPENAI[OpenAI<br/>GPT]
        GEMINI[Google<br/>Gemini]
    end

    subgraph Dealbrain
        SYNC[Sync Engine]
        PROCESS[Processing Pipeline]
        AGENT[Agent Layer]
        API[API Layer]
    end

    SFDC -->|CDC + Polling| SYNC
    SYNC -->|Bidirectional| SFDC
    GOOG -->|OAuth + Polling| SYNC
    GRAN -->|OAuth| SYNC
    GONG -->|Hexagonal Port| SYNC
    SLACK -->|Webhooks| SYNC
    NOTION -->|Webhooks| SYNC
    EXA -->|REST| PROCESS

    SYNC --> PROCESS
    PROCESS -->|Facts, Chunks, Entities| API

    CLAUDE --> AGENT
    OPENAI --> AGENT
    GEMINI --> AGENT
    AGENT --> API
```

## Current Use Case Inventory (by Domain)

### Opportunity (12 use cases)
- NewOpportunity (create + CRM sync)
- UpdateOpportunity (field edits + CRM sync)
- DeleteOpportunity
- UpdateVisibility (show/hide from pipeline)
- AddDomainToOpportunity (email domain tracking)
- RemoveDomainFromOpportunity
- DiscoverAccountDomains (extract domains from email data)
- GenerateStateOfDeal (AI synthesis)
- GenerateUpdatesForOpportunity (AI field value proposals)
- GenerateFieldsUpdate (batch field updates)
- SubmitInstruction (user instruction for AI context)
- AddContactToOpportunity (link via junction)

### Account (4 use cases)
- CreateAccount (+ CRM sync)
- UpdateAccount
- DeleteAccount
- UpsertFromSync (idempotent sync)

### Contact (6 use cases)
- CreateContact (+ CRM sync)
- UpdateContact
- DeleteContact
- UpsertFromSync
- ConfirmOnboardingContacts
- BackfillContactNames

### Artifact (6 use cases)
- CreateArtifact (upload/ingest)
- UpdateArtifact
- DeleteArtifact (soft delete)
- ProcessArtifact (parse → chunk → embed → extract facts → extract entities)
- ProcessTranscript (transcript-specific enrichment)
- SetBatchId (link artifacts to generation batch)

### Meeting + Calendar (2 use cases)
- SyncCalendarMeetings (Google Calendar → Meeting records)
- CreateMeeting (manual/webhook)

### Email (2 use cases)
- SyncGmailEmails (Gmail → Email records)
- CreateEmail (webhook/ingest)

### Transcript (2 use cases)
- SyncGranolaNotes (Granola → Transcript records)
- SyncTranscripts (Gong hexagonal sync)

### Integration (4 use cases)
- CreateIntegration (OAuth setup)
- HandleAuthCallback (OAuth flow)
- ConnectGoogleIntegration
- DeleteIntegration

### Field Pipeline (4 use cases)
- CreateFieldDefinition
- UpdateFieldDefinition
- GenerateFieldDescription (AI)
- GenerateSingleFieldUpdate (AI)

### User + Auth (4 use cases)
- SetupAuthkitUser (WorkOS)
- FindOrCreateOrganization
- UpdateUser
- AdminResetOnboarding

### Action Items (3 use cases)
- CreateActionItem
- UpdateActionItemStatus
- DeleteActionItems

### Saved Views (3 use cases)
- CreateSavedView
- UpdateSavedView
- DeleteSavedView

### Sync Engine (3 use cases)
- CreateSyncJob
- HandleCdcEvent (Salesforce CDC)
- SyncNotionPageMapping

### External Integrations (3 use cases)
- LinkSlackChannel
- SearchNotionPages
- SyncNotionPages

### Communication (2 use cases)
- CreateCommunicationProfile
- DraftMessage (AI)

### Reporting (2 queries)
- GenerateDailyDebrief (AI)
- GenerateDailyBrief (AI)

## Counts Summary

| Category | Count |
|----------|-------|
| Tables | 30 |
| Junction tables | 5 |
| Entities (domain models) | 28 |
| Repository interfaces | 22 |
| Use cases | ~56 |
| Queries | ~32 |
| Application services | 11 |
| REST controllers | 11 |
| Integration providers | 6 |
| Entity families | 4 + base |
