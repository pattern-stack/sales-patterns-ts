import {
  boolean,
  date,
  numeric,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { type InferSelectModel } from 'drizzle-orm';
import { contacts } from '../contacts/contact.entity';
import { opportunities } from '../opportunities/opportunity.entity';

// ============================================================================
// Enums
// ============================================================================

export const opportunityContactTypeEnum = pgEnum('opportunity_contact_type', [
  'champion',
  'blocker',
  'decision_maker',
  'influencer',
  'evaluator',
  'economic_buyer',
  'end_user',
  'coach',
]);

export const opportunityContactSourceEnum = pgEnum('opportunity_contact_source', [
  'manual',
  'system',
  'import',
  'integration',
  'ai',
]);

export const engagementLevelEnum = pgEnum('opportunity_contact_engagement_level', [
  'active',
  'passive',
  'ghosting',
  'unknown',
]);

export const sentimentEnum = pgEnum('opportunity_contact_sentiment', [
  'supportive',
  'neutral',
  'resistant',
  'unknown',
]);

// ============================================================================
// Table
// ============================================================================

export const opportunityContacts = pgTable(
  'opportunity_contacts',
  {
    id: uuid('id').primaryKey().defaultRandom(),

    // FK columns (auto-generated from relationship endpoints)
    contactId: uuid('contact_id').notNull().references(() => contacts.id, { onDelete: 'restrict' }),
    opportunityId: uuid('opportunity_id').notNull().references(() => opportunities.id, { onDelete: 'restrict' }),

    // Type taxonomy
    type: opportunityContactTypeEnum('type').notNull(),

    // Temporal validity
    validFrom: date('valid_from'),
    validTo: date('valid_to'),
    isCurrent: boolean('is_current').default(true),

    // Source tracking
    source: opportunityContactSourceEnum('source'),
    confidence: numeric('confidence', { precision: 3, scale: 2 }),

    // Custom fields
    isPrimary: boolean('is_primary').default(false),
    engagementLevel: engagementLevelEnum('engagement_level'),
    sentiment: sentimentEnum('sentiment'),
    externalId: text('external_id'),

    // Timestamps
    createdAt: timestamp('created_at').notNull().defaultNow(),
    updatedAt: timestamp('updated_at').notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('opportunity_contacts_unique_idx').on(table.contactId, table.opportunityId, table.type, table.validFrom),
  ],
);

export type OpportunityContact = InferSelectModel<typeof opportunityContacts>;
export type OpportunityContactInsert = typeof opportunityContacts.$inferInsert;
