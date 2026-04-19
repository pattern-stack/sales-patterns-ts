import {
  boolean,
  integer,
  numeric,
  pgTable,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import { type InferSelectModel } from 'drizzle-orm';

export const stages = pgTable(
  'stages',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id').notNull(),
    pipelineId: uuid('pipeline_id').notNull(),
    name: text('name').notNull(),
    externalId: text('external_id'),
    canonicalState: text('canonical_state'),
    displayOrder: integer('display_order').notNull(),
    isClosed: boolean('is_closed').default(false),
    isWon: boolean('is_won').default(false),
    probability: numeric('probability'),
    createdAt: timestamp('created_at').notNull().defaultNow(),
    updatedAt: timestamp('updated_at').notNull().defaultNow(),
    deletedAt: timestamp('deleted_at'),
  },
);

export type Stage = InferSelectModel<typeof stages>;
export type StageInsert = typeof stages.$inferInsert;
