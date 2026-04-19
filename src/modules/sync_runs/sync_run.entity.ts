import {
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import { type InferSelectModel } from 'drizzle-orm';

export const sync_runs = pgTable(
  'sync_runs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    integrationId: uuid('integration_id'),
    subscriptionId: uuid('subscription_id'),
    provider: text('provider').notNull(),
    direction: text('direction').notNull(),
    action: text('action').notNull(),
    entityType: text('entity_type'),
    status: text('status').notNull(),
    recordsFound: integer('records_found').notNull(),
    recordsProcessed: integer('records_processed').notNull(),
    cursorBefore: jsonb('cursor_before'),
    cursorAfter: jsonb('cursor_after'),
    durationMs: integer('duration_ms'),
    error: text('error'),
    startedAt: timestamp('started_at').notNull(),
    completedAt: timestamp('completed_at'),
  },
);

export type SyncRun = InferSelectModel<typeof sync_runs>;
export type SyncRunInsert = typeof sync_runs.$inferInsert;
