import {
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import { relations, type InferSelectModel } from 'drizzle-orm';
import { field_definitions } from '../field_definitions/field_definition.entity';

export const field_values = pgTable(
  'field_values',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    fieldDefinitionId: uuid('field_definition_id'),
    entityType: text('entity_type').notNull(),
    entityId: uuid('entity_id').notNull(),
    value: jsonb('value'),
    userId: uuid('user_id').notNull(),
    validFrom: timestamp('valid_from'),
    validTo: timestamp('valid_to'),
    createdAt: timestamp('created_at').notNull().defaultNow(),
    updatedAt: timestamp('updated_at').notNull().defaultNow(),
  },
);

export const field_valuesRelations = relations(field_values, ({ one }) => ({
  field_definition: one(field_definitions, {
    fields: [field_values.fieldDefinitionId],
    references: [field_definitions.id],
  }),
}));

export type FieldValue = InferSelectModel<typeof field_values>;
export type FieldValueInsert = typeof field_values.$inferInsert;
