# Knowledge Pipeline

> **Status:** Living Document
> **Owner:** Data Architecture
> **Last Updated:** 2025-04-16

---

## Overview

The knowledge pipeline is dealbrain's product differentiator. It transforms raw interaction signals (meetings, emails, documents) into structured intelligence (facts, entities, deal health assessments, field update proposals).

Every knowledge entity relates back to the four pillars:

```
┌───────────────────────────────────────────────────────────────┐
│  RAW SIGNALS                                                   │
│  Meetings, Emails, Documents, Transcripts, Web Research       │
└───────────────────────┬───────────────────────────────────────┘
                        │ ingest
                        ▼
┌───────────────────────────────────────────────────────────────┐
│  ARTIFACT                                                      │
│  Source content with status pipeline + content hash dedup      │
└───────────────────────┬───────────────────────────────────────┘
                        │ process
          ┌─────────────┼─────────────────┐
          ▼             ▼                 ▼
┌──────────────┐ ┌──────────────┐ ┌──────────────┐
│    CHUNK     │ │    FACT      │ │   ENTITY     │
│  (for RAG)   │ │ (extracted)  │ │ (recognized) │
└──────────────┘ └──────┬───────┘ └──────────────┘
                        │ propose
                        ▼
┌───────────────────────────────────────────────────────────────┐
│  PROPOSAL                                                      │
│  AI-generated field value changes (pending → approved/rejected)│
└───────────────────────────────────────────────────────────────┘
                        │ approved
                        ▼
┌───────────────────────────────────────────────────────────────┐
│  FOUR PILLARS                                                  │
│  Person, Organization, Opportunity, Engagement — enriched     │
└───────────────────────────────────────────────────────────────┘
```

---

## Design Principles

1. **Everything relates to the pillars** — knowledge entities are enrichment, not standalone
2. **Status pipeline** — every knowledge entity has a processing status (pending → processing → completed → failed)
3. **Idempotent processing** — content hash dedup prevents reprocessing
4. **User approval for write-back** — AI proposes, human approves changes to pillars
5. **Source tracking** — every fact knows which artifact it came from

---

## Knowledge Entities

All knowledge entities belong to the **knowledge** family and inherit common patterns: `processingStatus`, soft delete with `expiresAt`, and `findByOpportunityId`.

### Artifact

Source content ingested into the system. The entry point for all knowledge extraction.

```yaml
entity: artifact
table: artifacts
family: knowledge

fields:
  id:
    type: uuid
    primary: true

  tenant_id:
    type: uuid
    foreign_key: tenants.id

  # What it is
  type:
    type: enum
    values: [transcript, email, document, brain_dump, web_research]

  title:
    type: string
    required: true

  # Content (encrypted at rest)
  content:
    type: text
    encrypted: true

  content_hash:
    type: string
    description: SHA-256 for deduplication

  # Processing pipeline
  processing_status:
    type: enum
    values: [pending, processing, completed, failed]
    default: pending

  processed_at:
    type: datetime
    nullable: true

  error_message:
    type: text
    nullable: true

  # Relationships
  source_engagement_id:
    type: uuid
    foreign_key: engagements.id
    nullable: true
    description: The engagement this artifact came from (meeting transcript, email)

  opportunity_id:
    type: uuid
    foreign_key: opportunities.id
    nullable: true
    description: Primary opportunity this artifact relates to

  created_by:
    type: uuid
    foreign_key: users.id

  # Soft delete
  deleted_at:
    type: datetime
    nullable: true

  expires_at:
    type: datetime
    nullable: true

  created_at:
    type: datetime
    default: now()

  updated_at:
    type: datetime
    default: now()

constraints:
  - unique: [tenant_id, content_hash]
```

**Relates to pillars:**
- `ARTIFACT_OF` → Engagement (backing document for a meeting, email body)
- `UPLOADED_BY` → User (who created it)
- `ABOUT` → Opportunity (which deal does this relate to)
- `ABOUT` → Organization (mentioned companies)

### ArtifactContentChunk

Semantic search chunks for RAG. Created by the chunking stage of the processing pipeline.

```yaml
entity: artifact_content_chunk
table: artifact_content_chunks
family: knowledge

fields:
  id:
    type: uuid
    primary: true

  artifact_id:
    type: uuid
    foreign_key: artifacts.id

  # Content
  content:
    type: text

  chunk_index:
    type: integer
    description: Position in the artifact (0-based)

  # Embedding for semantic search
  embedding:
    type: vector
    dimensions: 1536
    description: OpenAI text-embedding-3-small

  # Metadata
  token_count:
    type: integer

  created_at:
    type: datetime
    default: now()
```

### Fact

Individual factual statements extracted from artifacts. The atomic unit of knowledge.

```yaml
entity: fact
table: facts
family: knowledge

fields:
  id:
    type: uuid
    primary: true

  tenant_id:
    type: uuid
    foreign_key: tenants.id

  # Content
  statement:
    type: text
    description: The factual statement in natural language

  # Provenance
  artifact_id:
    type: uuid
    foreign_key: artifacts.id
    description: Which artifact this was extracted from

  # Confidence
  confidence:
    type: float
    description: 0.0-1.0 extraction confidence

  # Temporal
  occurred_at:
    type: datetime
    nullable: true
    description: When this fact was true (if temporal)

  valid_from:
    type: date
    nullable: true

  valid_to:
    type: date
    nullable: true

  # Semantic search
  embedding:
    type: vector
    dimensions: 1536

  # Relationships
  opportunity_id:
    type: uuid
    foreign_key: opportunities.id
    nullable: true

  # System
  created_at:
    type: datetime
    default: now()
```

**Relates to pillars:**
- `EXTRACTED_FROM` → Artifact → Engagement (provenance chain)
- `ABOUT` → Opportunity (which deal does this inform)
- Contains → FactEntity (named entities mentioned in the fact)

### FactEntity

Named entities (people, companies, products) recognized within facts. Bridges facts to the canonical model.

```yaml
entity: fact_entity
table: fact_entities
family: knowledge

fields:
  id:
    type: uuid
    primary: true

  tenant_id:
    type: uuid
    foreign_key: tenants.id

  # Identity
  name:
    type: string
    description: The entity name as mentioned in text

  entity_type:
    type: enum
    values: [person, organization, product, technology, competitor, location]

  # Resolution (link to canonical model when possible)
  resolved_person_id:
    type: uuid
    foreign_key: persons.id
    nullable: true

  resolved_organization_id:
    type: uuid
    foreign_key: organizations.id
    nullable: true

  # System
  created_at:
    type: datetime
    default: now()

relationships:
  facts:
    type: many
    through: fact_entity_links
    description: Which facts mention this entity
```

### Proposal (OpportunityUpdate)

AI-generated proposals for field value changes. The output of the intelligence pipeline.

```yaml
entity: proposal
table: proposals
family: knowledge

fields:
  id:
    type: uuid
    primary: true

  tenant_id:
    type: uuid
    foreign_key: tenants.id

  # Target
  opportunity_id:
    type: uuid
    foreign_key: opportunities.id

  field_path:
    type: string
    description: Dot-notation path to the field being updated (e.g., "amount", "state_id")

  # Values
  proposed_value:
    type: jsonb
    description: The proposed new value

  current_value:
    type: jsonb
    nullable: true
    description: The value at time of proposal

  # Reasoning
  rationale:
    type: text
    description: AI-generated explanation of why this change is proposed

  # Status
  status:
    type: enum
    values: [pending, approved, rejected, expired]
    default: pending

  reviewed_by:
    type: uuid
    foreign_key: users.id
    nullable: true

  reviewed_at:
    type: datetime
    nullable: true

  # Batch tracking
  batch_id:
    type: uuid
    nullable: true
    description: Links proposals generated in the same batch

  # System
  created_at:
    type: datetime
    default: now()

  expires_at:
    type: datetime
    nullable: true

relationships:
  cited_facts:
    type: many
    through: proposal_facts
    description: Facts that support this proposal
```

### ProposalBatch (UpdateGenerationBatch)

Tracks batch proposal generation across multiple fields.

```yaml
entity: proposal_batch
table: proposal_batches
family: knowledge

fields:
  id:
    type: uuid
    primary: true

  tenant_id:
    type: uuid
    foreign_key: tenants.id

  opportunity_id:
    type: uuid
    foreign_key: opportunities.id

  # Progress
  status:
    type: enum
    values: [pending, processing, completed, failed]
    default: pending

  total_fields:
    type: integer

  completed_fields:
    type: integer
    default: 0

  # Trigger
  triggered_by:
    type: uuid
    foreign_key: users.id

  # System
  created_at:
    type: datetime
    default: now()

  completed_at:
    type: datetime
    nullable: true
```

---

## Processing Pipeline

### Stages

```
Artifact Created
      │
      ▼
┌─────────────┐
│   PARSE     │  Extract text content from source format
│             │  (HTML → text, PDF → text, audio → transcript)
└──────┬──────┘
       ▼
┌─────────────┐
│   CHUNK     │  Split into semantic chunks (overlapping windows)
│             │  Generate embeddings (text-embedding-3-small)
└──────┬──────┘
       ▼
┌─────────────┐
│  EXTRACT    │  LLM extracts individual facts with confidence scores
│  FACTS      │  Each fact gets its own embedding
└──────┬──────┘
       ▼
┌─────────────┐
│  RECOGNIZE  │  Identify named entities in facts
│  ENTITIES   │  Resolve to canonical Person/Organization when possible
└──────┬──────┘
       ▼
┌─────────────┐
│  PROPOSE    │  Match facts to opportunity fields
│  UPDATES    │  Generate proposals with rationale
└─────────────┘
```

### Status Machine

Every artifact moves through:

```
pending → processing → completed
                    ↘ failed
```

Failed artifacts can be retried. The pipeline is idempotent — reprocessing an artifact with the same content_hash skips if chunks/facts already exist.

### Hexagonal Port: LLM

The extraction and proposal stages use an LLM port:

```typescript
interface LlmPort {
  extractFacts(params: {
    content: string;
    context: { opportunityName: string; organizationName: string };
  }): Promise<ExtractedFact[]>;

  generateProposal(params: {
    facts: Fact[];
    fieldPath: string;
    currentValue: unknown;
    fieldDescription: string;
  }): Promise<ProposalDraft>;

  generateSummary(params: {
    facts: Fact[];
    opportunity: Opportunity;
  }): Promise<string>;
}
```

Provider adapters: Claude (primary), GPT (fallback), Gemini (embedding).

---

## Junction Tables

| Table | Links | Extra Fields |
|-------|-------|-------------|
| **fact_entity_links** | Fact ↔ FactEntity | mention_count, context_snippet |
| **proposal_facts** | Proposal ↔ Fact | relevance_score |

---

## How Knowledge Relates to Pillars

| Knowledge Entity | Relates To | Relationship |
|-----------------|-----------|-------------|
| Artifact | Engagement | `ARTIFACT_OF` — source content from an interaction |
| Artifact | Opportunity | `ABOUT` — which deal this informs |
| Artifact | User | `CREATED_BY` — who uploaded/ingested |
| Fact | Artifact | `EXTRACTED_FROM` — provenance |
| Fact | Opportunity | `ABOUT` — which deal this informs |
| FactEntity | Person | `RESOLVED_TO` — canonical person match |
| FactEntity | Organization | `RESOLVED_TO` — canonical org match |
| Proposal | Opportunity | `TARGETS` — which deal to update |
| Proposal | Fact | `CITES` — supporting evidence |

---

## Related Documents

- [Core Philosophy](./00-core-philosophy.md) - Why everything relates to pillars
- [Entity Definitions](./01-entity-definitions.md) - Core entity specs
- [Sync & Mapping System](./05-sync-mapping-system.md) - How proposals write back to CRM
- [Display System](./04-display-system.md) - How proposals render in UI
