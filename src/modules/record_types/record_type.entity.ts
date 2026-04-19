import {
  pgTable,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import { type InferSelectModel } from 'drizzle-orm';

export const record_types = pgTable(
  'record_types',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id').notNull(),
    entityType: text('entity_type').notNull(),
    name: text('name').notNull(),
    externalId: text('external_id'),
    provider: text('provider'),
    createdAt: timestamp('created_at').notNull().defaultNow(),
    updatedAt: timestamp('updated_at').notNull().defaultNow(),
    deletedAt: timestamp('deleted_at'),
  },
);

export type RecordType = InferSelectModel<typeof record_types>;
export type RecordTypeInsert = typeof record_types.$inferInsert;
