/**
 * HAND-EXTENDED GENERATED FILE
 *
 * Codegen produced the base table definition. Hand-added: the composite
 * unique index `(entity_type, entity_id, field_definition_id)` that
 * backs FieldValueRepository.upsertCurrentValues. First-cut: one current
 * row per (entity_type, entity_id, field_def_id); a partial unique index
 * keyed on `WHERE valid_to IS NULL` is the later temporal-aware step.
 *
 * See: docs/hand-extended-generated-files.md
 */
import {
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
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
  (t) => ({
    // Composite uniqueness for the current-value upsert path. Keep this
    // name stable — FieldValueRepository.upsertCurrentValues names it as
    // the ON CONFLICT target.
    uxCurrentCell: uniqueIndex('field_values_entity_type_entity_id_field_def_id_uq').on(
      t.entityType,
      t.entityId,
      t.fieldDefinitionId,
    ),
  }),
);

export const field_valuesRelations = relations(field_values, ({ one }) => ({
  field_definition: one(field_definitions, {
    fields: [field_values.fieldDefinitionId],
    references: [field_definitions.id],
  }),
}));

export type FieldValue = InferSelectModel<typeof field_values>;
export type FieldValueInsert = typeof field_values.$inferInsert;
