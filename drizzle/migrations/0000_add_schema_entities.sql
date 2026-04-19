CREATE TYPE "public"."opportunity_contact_engagement_level" AS ENUM('active', 'passive', 'ghosting', 'unknown');--> statement-breakpoint
CREATE TYPE "public"."opportunity_contact_source" AS ENUM('manual', 'system', 'import', 'integration', 'ai');--> statement-breakpoint
CREATE TYPE "public"."opportunity_contact_type" AS ENUM('champion', 'blocker', 'decision_maker', 'influencer', 'evaluator', 'economic_buyer', 'end_user', 'coach');--> statement-breakpoint
CREATE TYPE "public"."opportunity_contact_sentiment" AS ENUM('supportive', 'neutral', 'resistant', 'unknown');--> statement-breakpoint
CREATE TABLE "field_definitions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"entity_type" text NOT NULL,
	"key" text NOT NULL,
	"label" text NOT NULL,
	"data_type" text NOT NULL,
	"field_kind" text,
	"provider" text,
	"is_custom" boolean DEFAULT false NOT NULL,
	"is_required" boolean DEFAULT false NOT NULL,
	"picklist_values" jsonb,
	"user_id" uuid NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	"deleted_at" timestamp
);
--> statement-breakpoint
CREATE TABLE "field_values" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"field_definition_id" uuid,
	"entity_type" text NOT NULL,
	"entity_id" uuid NOT NULL,
	"value" jsonb,
	"user_id" uuid NOT NULL,
	"valid_from" timestamp,
	"valid_to" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "opportunity_contacts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"contact_id" uuid NOT NULL,
	"opportunity_id" uuid NOT NULL,
	"type" "opportunity_contact_type" NOT NULL,
	"valid_from" date,
	"valid_to" date,
	"is_current" boolean DEFAULT true,
	"source" "opportunity_contact_source",
	"confidence" numeric(3, 2),
	"is_primary" boolean DEFAULT false,
	"engagement_level" "opportunity_contact_engagement_level",
	"sentiment" "opportunity_contact_sentiment",
	"external_id" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "pipelines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"name" text NOT NULL,
	"external_id" text,
	"provider" text,
	"is_default" boolean DEFAULT false,
	"display_order" integer,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	"deleted_at" timestamp
);
--> statement-breakpoint
CREATE TABLE "record_types" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"entity_type" text NOT NULL,
	"name" text NOT NULL,
	"external_id" text,
	"provider" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	"deleted_at" timestamp
);
--> statement-breakpoint
CREATE TABLE "stages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"pipeline_id" uuid NOT NULL,
	"name" text NOT NULL,
	"external_id" text,
	"canonical_state" text,
	"display_order" integer NOT NULL,
	"is_closed" boolean DEFAULT false,
	"is_won" boolean DEFAULT false,
	"probability" numeric,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	"deleted_at" timestamp
);
--> statement-breakpoint
ALTER TABLE "opportunity_contacts" ADD CONSTRAINT "opportunity_contacts_contact_id_contacts_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."contacts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "opportunity_contacts" ADD CONSTRAINT "opportunity_contacts_opportunity_id_opportunities_id_fk" FOREIGN KEY ("opportunity_id") REFERENCES "public"."opportunities"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "field_values_entity_type_entity_id_field_def_id_uq" ON "field_values" USING btree ("entity_type","entity_id","field_definition_id");--> statement-breakpoint
CREATE UNIQUE INDEX "opportunity_contacts_unique_idx" ON "opportunity_contacts" USING btree ("contact_id","opportunity_id","type","valid_from");