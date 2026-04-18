import {
  boolean,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import { type InferSelectModel } from 'drizzle-orm';

export const field_definitions = pgTable(
  'field_definitions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    entityType: text('entity_type').notNull(),
    key: text('key').notNull(),
    label: text('label').notNull(),
    dataType: text('data_type').notNull(),
    fieldKind: text('field_kind'),
    provider: text('provider'),
    isCustom: boolean('is_custom').notNull().default(false),
    isRequired: boolean('is_required').notNull().default(false),
    picklistValues: jsonb('picklist_values'),
    userId: uuid('user_id').notNull(),
    createdAt: timestamp('created_at').notNull().defaultNow(),
    updatedAt: timestamp('updated_at').notNull().defaultNow(),
    deletedAt: timestamp('deleted_at'),
  },
);

export type FieldDefinition = InferSelectModel<typeof field_definitions>;
export type FieldDefinitionInsert = typeof field_definitions.$inferInsert;
