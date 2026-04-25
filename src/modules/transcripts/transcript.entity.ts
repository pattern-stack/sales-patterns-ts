/**
 * SCAFFOLDING STUB — DELETE AFTER `pts codegen entity new transcript`.
 *
 * Hand-authored to keep `bun x tsc --noEmit` clean while the sync-subsystem
 * demo PR ships without committing codegen output. Codegen will overwrite
 * this with the real Drizzle pgTable + InferSelectModel.
 *
 * Mirrors the column shape codegen produces from `entities/transcript.yaml`
 * which itself is grounded in v1's production `Transcript` entity at
 * `dealbrain/apps/backend/src/domain/transcripts/transcript.entity.ts`.
 *
 * Tracked at: see PR description for the demo (companion to issue #50).
 */

import {
	type AnyPgColumn,
	integer,
	jsonb,
	pgTable,
	text,
	timestamp,
	uuid,
	varchar,
} from "drizzle-orm/pg-core";
import { type InferSelectModel, relations } from "drizzle-orm";
import { opportunities } from "@modules/opportunities/opportunity.entity";

export const transcripts = pgTable("transcripts", {
	id: uuid("id").primaryKey().defaultRandom(),
	userId: uuid("user_id").notNull(),
	opportunityId: uuid("opportunity_id").references(
		(): AnyPgColumn => opportunities.id,
		{ onDelete: "restrict" },
	),
	source: varchar("source", { length: 32 }).notNull(),
	title: text("title").notNull(),
	occurredAt: timestamp("occurred_at").notNull(),
	durationSeconds: integer("duration_seconds"),
	creatorName: text("creator_name"),
	creatorEmail: text("creator_email"),
	attendees: jsonb("attendees").notNull().default([]),
	transcript: text("transcript"),
	segments: jsonb("segments"),
	summary: text("summary"),
	actionItems: text("action_items"),
	calendarEventId: text("calendar_event_id"),
	externalLink: text("external_link"),
	provider: varchar("provider"),
	// external_id_tracking behavior
	externalId: varchar("external_id"),
	providerMetadata: jsonb("provider_metadata"),
	// user_tracking behavior
	createdBy: uuid("created_by"),
	updatedBy: uuid("updated_by"),
	// timestamps behavior
	createdAt: timestamp("created_at").notNull().defaultNow(),
	updatedAt: timestamp("updated_at").notNull().defaultNow(),
	// soft_delete behavior
	deletedAt: timestamp("deleted_at"),
});

export const transcriptsRelations = relations(transcripts, ({ one }) => ({
	opportunity: one(opportunities, {
		fields: [transcripts.opportunityId],
		references: [opportunities.id],
	}),
}));

export type Transcript = InferSelectModel<typeof transcripts>;
export type TranscriptInsert = typeof transcripts.$inferInsert;
