import {
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import { type InferSelectModel } from 'drizzle-orm';

export const sync_run_items = pgTable(
  'sync_run_items',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    syncRunId: uuid('sync_run_id').notNull(),
    entityType: text('entity_type').notNull(),
    externalId: text('external_id').notNull(),
    localId: uuid('local_id'),
    operation: text('operation').notNull(),
    status: text('status').notNull(),
    changedFields: jsonb('changed_fields').notNull(),
    title: text('title'),
    error: text('error'),
    createdAt: timestamp('created_at').notNull(),
  },
);

export type SyncRunItem = InferSelectModel<typeof sync_run_items>;
export type SyncRunItemInsert = typeof sync_run_items.$inferInsert;
