# Relationship Taxonomy

> **Status:** Living Document
> **Owner:** Data Architecture
> **Last Updated:** 2025-01-27

---

## Overview

Relationships are first-class entities. They are typed, temporal, and carry metadata.

This document catalogs the relationship types between core entities. Each relationship type is a **junction table** with specific semantics.

---

## Relationship Categories

```
┌────────────────────────────────────────────────────────────────┐
│                     PERSON ↔ ORGANIZATION                      │
│         Employment, advisory, investment, board roles          │
└────────────────────────────────────────────────────────────────┘
                              │
┌──────────────────────┐      │      ┌──────────────────────┐
│   PERSON ↔ PERSON    │      │      │   ORG ↔ ORG          │
│   Reporting, network │      │      │   Hierarchy, partner │
└──────────────────────┘      │      └──────────────────────┘
                              │
┌────────────────────────────────────────────────────────────────┐
│                     PERSON ↔ OPPORTUNITY                       │
│              Deal roles: champion, blocker, etc.               │
└────────────────────────────────────────────────────────────────┘
                              │
┌────────────────────────────────────────────────────────────────┐
│                    ENGAGEMENT ↔ EVERYTHING                     │
│         Activities connect to people, orgs, opportunities      │
└────────────────────────────────────────────────────────────────┘
```

---

## Person ↔ Organization

How people relate to companies. The most relationship-rich category.

| Relationship Type | Description | Temporal | Key Metadata |
|-------------------|-------------|----------|--------------|
| `EMPLOYED_BY` | Current or past employment | Yes | role_title, department, seniority, start/end dates |
| `FOUNDED` | Founded the company | Yes | founder_type (sole, co-founder) |
| `ADVISES` | Advisory relationship | Yes | advisory_type (formal, informal), compensation |
| `BOARD_MEMBER` | Serves on board | Yes | board_role (member, chair, observer) |
| `INVESTED_IN` | Personal investment | Yes | investment_type (angel, LP) |
| `CONSULTED_FOR` | Consulting engagement | Yes | engagement_type, project |

### Employment Detail

The `EMPLOYED_BY` relationship carries the richest metadata:

```yaml
person_organization_employment:
  person_id: uuid
  organization_id: uuid
  relationship_type: EMPLOYED_BY

  # Role details
  role_title: string
  department: string?
  seniority_level: enum [IC, LEAD, MANAGER, DIRECTOR, VP, C_LEVEL, FOUNDER]

  # Buying context (critical for sales)
  buying_authority: enum [NONE, INFLUENCER, RECOMMENDER, DECISION_MAKER, BUDGET_OWNER]
  technical_authority: enum [NONE, USER, EVALUATOR, ARCHITECT, OWNER]

  # Temporal
  started_at: date
  ended_at: date?        # null = current
  is_current: boolean    # denormalized for query performance

  # Source tracking
  source: enum [USER_INPUT, CRM_SYNC]
```

---

## Person ↔ Person

How people relate to each other. Powers org charts and network graphs.

| Relationship Type | Description | Temporal | Key Metadata |
|-------------------|-------------|----------|--------------|
| `REPORTS_TO` | Direct reporting relationship | Yes | org context (at which company) |
| `MANAGES` | Inverse of REPORTS_TO | Yes | org context |
| `KNOWS` | General network connection | No | strength, context, introduced_by |
| `INTRODUCED_BY` | Referral tracking | No | introduction_date, context |
| `WORKED_WITH` | Past collaboration | Yes | org/project context, dates |

### Network Relationships

```yaml
person_person_network:
  person_a_id: uuid
  person_b_id: uuid
  relationship_type: enum [KNOWS, INTRODUCED_BY, WORKED_WITH]

  # Context
  context: string?           # "Met at Dreamforce 2024"
  organization_id: uuid?     # Where they worked together

  # Strength (for KNOWS)
  strength: enum [STRONG, MODERATE, WEAK, UNKNOWN]

  # For INTRODUCED_BY
  introducer_id: uuid?
  introduction_date: date?

  # Source
  source: enum [USER_INPUT, CRM_SYNC]
```

---

## Person ↔ Opportunity

How people participate in deals. **Critical for sales intelligence.**

| Relationship Type | Description | Key Metadata |
|-------------------|-------------|--------------|
| `CHAMPION` | Internal advocate for the deal | engagement_level, influence_score |
| `BLOCKER` | Actively opposing or stalling | blocker_reason, mitigation_status |
| `DECISION_MAKER` | Has authority to approve | decision_scope (technical, business, budget) |
| `INFLUENCER` | Shapes the decision | influence_type, sentiment |
| `EVALUATOR` | Assessing/testing the product | evaluation_status, feedback |
| `END_USER` | Will use the product if purchased | use_case, enthusiasm |
| `ECONOMIC_BUYER` | Controls the budget | budget_range, fiscal_timing |
| `COACH` | Helping us navigate the deal | reliability, intel_quality |

### Deal Participation

```yaml
person_opportunity_role:
  person_id: uuid
  opportunity_id: uuid
  role: enum [CHAMPION, BLOCKER, DECISION_MAKER, INFLUENCER, EVALUATOR, END_USER, ECONOMIC_BUYER, COACH]

  # Engagement
  engagement_level: enum [HIGHLY_ENGAGED, ENGAGED, PASSIVE, DISENGAGED, UNKNOWN]
  last_interaction: datetime
  interaction_count: integer

  # Sentiment
  sentiment: enum [POSITIVE, NEUTRAL, SKEPTICAL, NEGATIVE, UNKNOWN]
  sentiment_trend: enum [IMPROVING, STABLE, DECLINING, UNKNOWN]

  # Role-specific
  influence_score: float?      # 0-1, for INFLUENCER/CHAMPION
  blocker_reason: string?      # for BLOCKER
  decision_scope: enum?        # for DECISION_MAKER: TECHNICAL, BUSINESS, BUDGET, FINAL

  # Temporal
  identified_at: date
  role_changed_at: date?

  # Source
  source: enum [USER_INPUT, CRM_SYNC]
```

---

## Organization ↔ Organization

Corporate structure and partnerships.

| Relationship Type | Description | Temporal | Key Metadata |
|-------------------|-------------|----------|--------------|
| `PARENT_OF` | Corporate hierarchy | Yes | ownership_percent, relationship_type |
| `SUBSIDIARY_OF` | Inverse of PARENT_OF | Yes | legal vs operational distinction |
| `ACQUIRED` | M&A relationship | Yes | acquisition_date, integration_status |
| `PARTNER_OF` | Business partnership | Yes | partner_type, agreement_status |
| `COMPETES_WITH` | Competitive relationship | No | competition_intensity, overlap_areas |
| `VENDOR_OF` | Supplier relationship | Yes | vendor_category, contract_status |

### Corporate Hierarchy

```yaml
organization_hierarchy:
  parent_id: uuid
  child_id: uuid
  relationship_type: enum [PARENT_OF, SUBSIDIARY_OF, DIVISION_OF, ACQUIRED]

  # Structure
  hierarchy_type: enum [LEGAL, OPERATIONAL, REPORTING]
  ownership_percent: float?

  # Temporal
  effective_from: date
  effective_to: date?

  # M&A context
  acquisition_date: date?
  integration_status: enum?
```

---

## Opportunity ↔ Organization

The target of a deal.

| Relationship Type | Description | Key Metadata |
|-------------------|-------------|--------------|
| `SELLING_TO` | Primary target organization | is_primary, deal_type |
| `INFLUENCED_BY` | Parent org influencing decision | influence_type |
| `PARTNERING_WITH` | Partner involved in deal | partner_role |

```yaml
opportunity_organization:
  opportunity_id: uuid
  organization_id: uuid
  relationship_type: enum [SELLING_TO, INFLUENCED_BY, PARTNERING_WITH]

  is_primary: boolean         # The main target

  # For PARTNERING_WITH
  partner_role: enum?         # RESELLER, IMPLEMENTER, CO_SELLER
```

---

## Engagement ↔ Everything

Activities connect to all core entities.

| Connection | Relationship Types |
|------------|-------------------|
| Engagement → Person | `ATTENDED_BY`, `ORGANIZED_BY`, `MENTIONED` |
| Engagement → Organization | `REGARDING`, `HOSTED_BY` |
| Engagement → Opportunity | `ADVANCES`, `RELATED_TO` |
| Engagement → Engagement | `FOLLOW_UP_TO`, `SCHEDULED_FROM` |

```yaml
engagement_participants:
  engagement_id: uuid
  person_id: uuid
  role: enum [ORGANIZER, ATTENDEE, MENTIONED, ABSENT_INVITED]

  # Participation quality
  spoke: boolean
  talk_time_percent: float?
  sentiment_expressed: enum?

  # For meetings
  accepted: boolean?
  attended: boolean?
```

---

## Relationship Properties (Common)

All relationships share certain properties:

```yaml
# Every relationship junction includes:
common_fields:
  id: uuid                    # Relationship instance ID
  created_at: datetime
  updated_at: datetime

  # Temporal validity
  valid_from: date?
  valid_to: date?             # null = current/ongoing

  # Source tracking
  source: enum                # Where did we learn this?

  # Audit
  created_by: uuid?           # User who created (if manual)
```

---

## Source Types

Where relationship information comes from:

| Source | Description |
|--------|-------------|
| `USER_INPUT` | Manually entered by user |
| `CRM_SYNC` | Imported from Salesforce/HubSpot |

Additional sources may be added as agentic features are built (LinkedIn enrichment, email parsing, meeting inference, etc.).

---

## Summary

| Category | Key Relationship Types |
|----------|----------------------|
| Person ↔ Org | EMPLOYED_BY, ADVISES, BOARD_MEMBER, INVESTED_IN |
| Person ↔ Person | REPORTS_TO, KNOWS, INTRODUCED_BY, WORKED_WITH |
| Person ↔ Opportunity | CHAMPION, BLOCKER, DECISION_MAKER, INFLUENCER, EVALUATOR |
| Org ↔ Org | PARENT_OF, ACQUIRED, PARTNER_OF, COMPETES_WITH |
| Opportunity ↔ Org | SELLING_TO, INFLUENCED_BY, PARTNERING_WITH |
| Engagement ↔ * | ATTENDED_BY, REGARDING, ADVANCES, FOLLOW_UP_TO |

All relationships are:
- **Typed** (explicit enum)
- **Temporal** (valid_from/valid_to where applicable)
- **Sourced** (we know where the data came from)

---

## Related Documents

- [Core Philosophy](./00-core-philosophy.md) - Why relationships are first-class
- [Dimension Sets](./02-dimension-sets.md) - How attributes attach to entities
- [Entity Definitions](./01-entity-definitions.md) - Core entity specs
