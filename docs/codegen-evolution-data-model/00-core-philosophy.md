# Data Model Philosophy

> **Status:** Living Document — Long-Term Vision
> **Owner:** Data Architecture
> **Last Updated:** 2025-01-27
>
> **Note (2026-04-16):** This document describes the aspirational canonical model
> (Person/Organization/Opportunity/Engagement pillars). The **immediate build**
> follows `specs/2026-04-16-crm-sync-engine-overhaul.md` which uses pragmatic
> naming: `opportunity`, `account`, `contact` (ADR-1). The concepts in this doc
> inform long-term direction — relationships-as-first-class, temporal tracking,
> dimension sets, display system — but the entity naming and build order follow
> the CRM sync spec.

---

## The Core Belief

**We are not building a Salesforce wrapper. We are building a first-class CRM.**

Every CRM - Salesforce, HubSpot, Dynamics, Pipedrive - tracks the same fundamental reality:
- **People** (buyers, contacts, stakeholders)
- **Organizations** (companies, accounts, buying entities)
- **Opportunities** (deals, sales motions, revenue chances)

The configuration varies. The underlying truth does not.

Our approach: Build the richest possible representation of sales reality, then map to/from whatever external systems users have. Not the other way around.

---

## Why This Matters

### The Problem With CRM-First Thinking

When you model your data around Salesforce's schema, you inherit:
- Their field limitations
- Their relationship constraints
- Their historical baggage
- Every customer's unique misconfiguration

You end up with 10,000 slightly different data models, none of which represent reality well.

### The Canonical Model Advantage

When you model your data around **sales reality**:
- Agentic systems (transcripts, calendars, web research) enrich a clean model
- Cross-customer intelligence becomes possible (patterns across normalized data)
- New integrations become a mapping problem, not a schema redesign
- Users get the CRM they wish they had, with their data

---

## The Four Pillars

Everything in our system relates to one of four core entity types:

```
┌─────────────────┐     ┌─────────────────┐     ┌─────────────────┐
│     PERSON      │     │  ORGANIZATION   │     │  OPPORTUNITY    │
│  (The Buyer)    │────▶│ (Buying Entity) │◀────│   (The Deal)    │
└─────────────────┘     └─────────────────┘     └─────────────────┘
        │                       │                       │
        ▼                       ▼                       ▼
   Relationships           Hierarchy              Lifecycle
                                                        │
                               ┌────────────────────────┘
                               ▼
                    ┌─────────────────┐
                    │   ENGAGEMENT    │
                    │ (The Activity)  │
                    └─────────────────┘
```

### 1. Person (The Buyer)

A human being in the sales ecosystem.

**Key insight:** People exist independent of where they work. Job changes don't create new people - they create new relationships.

**Identity:** Email is the practical identifier (with deduplication logic for work/personal).

**What we track:**
- Who they are (name, contact info, social profiles)
- Where they've worked (temporal employment history)
- How they relate to deals (their role in specific opportunities)
- Their influence patterns (decision maker? technical influencer? blocker?)

### 2. Organization (The Buying Entity)

An entity that can purchase something.

**Key insight:** Organizations are hierarchical and self-referential. Amazon, AWS, and AWS Sales Engineering can all be organizations with parent/child relationships.

**What we track:**
- Identity (name, domain, industry)
- Hierarchy (parent organizations, divisions, subsidiaries)
- Firmographics (size, revenue, location)
- Relationship to deals (which orgs are we selling to?)

### 3. Opportunity (The Deal)

A finite sales motion with a beginning and an end.

**Key insight:** "Finite" is critical. An opportunity is time-bound. It will be won, lost, or stalled. It represents a specific attempt to sell something to someone.

**What we track:**
- The target (which organization/buyer)
- The value (amount, products, terms)
- The stage (where in the sales process)
- The timeline (when do we expect resolution)
- The participants (who's involved, in what role)

### 4. Engagement (The Activity)

An interaction signal that informs everything else.

**Key insight:** Engagements are where our agentic value lives. Meetings, emails, calls, deal room activity - these are the raw signals that feed relationship strength, buyer intent, and deal health.

**What we track:**
- The interaction (meeting, email, call, document share)
- The participants (which people were involved)
- The context (which opportunity/organization does this relate to)
- The content (transcript, summary, action items)
- The signals (sentiment, topics, commitments)

---

## The Relationship Model

The power is in the relationships, not the entities. We model relationships as first-class objects.

### Person ↔ Organization

```yaml
PersonOrganizationRelationship:
  person_id: uuid
  organization_id: uuid
  relationship_type: enum  # EMPLOYED, ADVISOR, BOARD_MEMBER, INVESTOR
  role_title: string
  department: string?
  seniority_level: enum
  buying_authority: enum  # DECISION_MAKER, INFLUENCER, BLOCKER, CHAMPION
  valid_from: date
  valid_to: date?         # null = current
  confidence: float       # source quality
  source: enum            # CRM_SYNC, LINKEDIN, MEETING_TRANSCRIPT, USER_INPUT
```

This handles:
- Job changes (temporal validity)
- Multiple roles at same org (consultant + board member)
- Confidence scoring from different sources
- The "used to work at" case natively

### Person ↔ Person

```yaml
PersonPersonRelationship:
  person_a_id: uuid
  person_b_id: uuid
  relationship_type: enum  # REPORTS_TO, KNOWS, INTRODUCED_BY
  context: string?         # "Met at Dreamforce 2024"
  strength: enum           # STRONG, MODERATE, WEAK
  source: enum
```

### Person ↔ Opportunity

```yaml
PersonOpportunityRelationship:
  person_id: uuid
  opportunity_id: uuid
  role: enum               # CHAMPION, BLOCKER, DECISION_MAKER, INFLUENCER, EVALUATOR
  engagement_level: enum   # ACTIVE, PASSIVE, UNKNOWN
  sentiment: enum?         # POSITIVE, NEUTRAL, NEGATIVE
  notes: text?
```

**Critical distinction:** This is their role in THIS deal, not their general title. A VP might be a blocker on one deal and a champion on another.

### Organization ↔ Organization

```yaml
OrganizationRelationship:
  parent_id: uuid
  child_id: uuid
  relationship_type: enum  # PARENT_OF, SUBSIDIARY_OF, PARTNER_OF, ACQUIRED
  valid_from: date
  valid_to: date?
```

---

## How New Concepts Relate Back

When introducing any new entity or concept, it must relate to the four pillars:

| New Concept | Relates To | Relationship Type |
|-------------|------------|-------------------|
| **File** | Engagement | `ARTIFACT_OF` (backing document for a meeting) |
| **File** | Person | `UPLOADED_BY`, `SENT_BY`, `RECEIVED_BY` |
| **File** | Organization | `BELONGS_TO`, `ABOUT` |
| **File** | Opportunity | `ATTACHED_TO`, `PROPOSAL_FOR` |
| **Task** | Engagement | `CREATED_FROM` (action item from meeting) |
| **Task** | Person | `ASSIGNED_TO`, `CREATED_BY` |
| **Task** | Opportunity | `RELATED_TO` |
| **Note** | Engagement | `TAKEN_DURING` |
| **Note** | Person/Org/Opp | `ABOUT` |

Everything is an **ACTION OF**, **RESULT OF**, **ARTIFACT OF**, or **SIGNAL FOR** something in the core model.

---

## The Opportunity Identity Problem

Different organizations use "Opportunity" differently. We've identified 5 patterns:

| Pattern | How They Think | Our Mapping |
|---------|---------------|-------------|
| **Simple Deals** | 1 Account = 1 Opportunity at a time | Opportunity → Organization (1:1 active) |
| **Land & Expand** | Multiple parallel opportunities per account | Multiple Opportunities → Organization |
| **Annual Renewal** | Same account, new opportunity each cycle | Opportunity has `cycle` or `period` |
| **Hierarchical** | Opportunities attach to sub-orgs | Opportunity → Organization (at any level) |
| **Evergreen** | One opportunity forever, amended | We model as multiple, they sync as one |

**Our solution:** During onboarding, we ask users how they think about opportunities. This configures their sync mapping, not our internal model.

---

## The Mapping Layer

Our internal model is rich. External CRMs are constrained. The mapping layer bridges them.

```
┌─────────────────────────────────────────────────────────────┐
│                    OUR CANONICAL MODEL                       │
│  (Rich, temporal, relationship-first)                       │
└──────────────────────────┬──────────────────────────────────┘
                           │
                    ┌──────┴──────┐
                    │   MAPPER    │
                    └──────┬──────┘
                           │
        ┌──────────────────┼──────────────────┐
        │                  │                  │
        ▼                  ▼                  ▼
┌───────────────┐  ┌───────────────┐  ┌───────────────┐
│   Salesforce  │  │    HubSpot    │  │    Custom     │
│   Instance A  │  │   Instance    │  │      API      │
└───────────────┘  └───────────────┘  └───────────────┘
```

**Principles:**
- We never modify their CRM directly - we suggest changes, they approve
- We write back to the lowest granularity possible
- Conflicts are resolved by user decision, not automation
- Per-connection mapping configuration

---

## Onboarding as Configuration

We don't ask users to understand our data model. We ask them about their reality:

1. **"How do you organize your accounts?"**
   - Flat list → Simple organization model
   - Parent/child → Enable hierarchy
   - By region/vertical → Enable tagging

2. **"What does an 'opportunity' mean to you?"**
   - One deal at a time → Simple pattern
   - Multiple parallel deals → Land & expand pattern
   - Annual renewals → Renewal pattern

3. **"Who are the key people in a deal?"**
   - Just the main contact → Simple buyer relationship
   - Committee decisions → Multi-stakeholder model
   - Technical + business + executive → Role-based model

Their answers configure the mapping, not the model.

---

## Related Documents

- [Entity Definitions](./01-entity-definitions.md) - Core entity field specifications
- [Dimension Sets](./02-dimension-sets.md) - Reusable attribute groups
- [Relationship Taxonomy](./03-relationship-taxonomy.md) - Complete relationship type catalog
- [Display System](./04-display-system.md) - Column catalogs and type generation
- [Sync & Mapping System](./05-sync-mapping-system.md) - CRM bridge and provider adapters
- [Entity Store](./06-entity-store.md) - Frontend unified data access layer
- [Knowledge Pipeline](./07-knowledge-pipeline.md) - AI extraction and proposal system

---

## When Direct Fields Belong on Core

Core entities should have fields that are needed for **every list view query**. Don't force joins for basic operations.

**Direct FKs are appropriate when:**
1. **The relationship is definitional** — The entity doesn't make sense without it
2. **You need it for basic list views** — If every query joins this, put it on core
3. **History is tracked separately** — The current value lives on core; changes go to a history table

| Entity | Direct FK/Field | Justification |
|--------|-----------------|---------------|
| Organization | `parent_id` | Structural hierarchy |
| Engagement | `created_by` | Definitional |
| Opportunity | `organization_id` | Every deal has a target |
| Opportunity | `owner_id` | Every deal has an owner (history tracked separately) |
| Opportunity | `state_id` | Every deal has a stage (history tracked separately) |
| Opportunity | `amount`, `currency` | Core to what a deal is |
| Opportunity | `expected_close_date` | Core to pipeline views |

**Use junctions/dimensions when:**
- The data is optional enrichment (firmographics, extended financials)
- Cardinality could be many (line items, additional targets)
- It's a rare relationship (consortium deals)

---

## Design Principles (Summary)

1. **Model reality, not tools** - Our schema represents sales truth, not Salesforce fields
2. **Relationships are first-class** - Typed, temporal, sourced edges between entities
3. **Everything relates to the four pillars** - New concepts must connect to Person, Org, Opportunity, or Engagement
4. **Temporal by default** - Relationships have `valid_from`/`valid_to`, history is preserved
5. **Source-aware** - Every piece of data knows where it came from and how confident we are
6. **User-configured, not hardcoded** - Onboarding questions configure sync, not schema
7. **Suggest, don't force** - Write-back is always a user decision
8. **Pragmatic core** - Put fields on core if every list view needs them; use junctions for optional/many relationships
