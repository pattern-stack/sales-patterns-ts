-- Add new schema named "public"
CREATE SCHEMA IF NOT EXISTS "public";
-- Set comment to schema: "public"
COMMENT ON SCHEMA "public" IS 'standard public schema';
-- Create "field_values" table
CREATE TABLE "public"."field_values" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "field_definition_id" uuid NULL,
  "entity_type" text NOT NULL,
  "entity_id" uuid NOT NULL,
  "value" jsonb NULL,
  "user_id" uuid NOT NULL,
  "valid_from" timestamp NULL,
  "valid_to" timestamp NULL,
  "created_at" timestamp NOT NULL DEFAULT now(),
  "updated_at" timestamp NOT NULL DEFAULT now(),
  PRIMARY KEY ("id")
);
-- Create index "field_values_entity_type_entity_id_field_def_id_uq" to table: "field_values"
CREATE UNIQUE INDEX "field_values_entity_type_entity_id_field_def_id_uq" ON "public"."field_values" ("entity_type", "entity_id", "field_definition_id");
-- Create "record_types" table
CREATE TABLE "public"."record_types" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "user_id" uuid NOT NULL,
  "entity_type" text NOT NULL,
  "name" text NOT NULL,
  "external_id" text NULL,
  "provider" text NULL,
  "created_at" timestamp NOT NULL DEFAULT now(),
  "updated_at" timestamp NOT NULL DEFAULT now(),
  "deleted_at" timestamp NULL,
  PRIMARY KEY ("id")
);
-- Create enum type "opportunity_contact_source"
CREATE TYPE "public"."opportunity_contact_source" AS ENUM ('manual', 'system', 'import', 'integration', 'ai');
-- Create enum type "opportunity_contact_type"
CREATE TYPE "public"."opportunity_contact_type" AS ENUM ('champion', 'blocker', 'decision_maker', 'influencer', 'evaluator', 'economic_buyer', 'end_user', 'coach');
-- Create enum type "opportunity_contact_sentiment"
CREATE TYPE "public"."opportunity_contact_sentiment" AS ENUM ('supportive', 'neutral', 'resistant', 'unknown');
-- Create "accounts" table
CREATE TABLE "public"."accounts" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "parent_account_id" uuid NULL,
  "user_id" uuid NOT NULL,
  "name" text NOT NULL,
  "website" text NULL,
  "industry" text NULL,
  "email_domain" text NULL,
  "is_visible" boolean NOT NULL DEFAULT true,
  "external_id" character varying NULL,
  "provider" character varying NULL,
  "provider_metadata" jsonb NULL,
  "created_at" timestamp NOT NULL DEFAULT now(),
  "updated_at" timestamp NOT NULL DEFAULT now(),
  "deleted_at" timestamp NULL,
  PRIMARY KEY ("id")
);
-- Create "contacts" table
CREATE TABLE "public"."contacts" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "account_id" uuid NULL,
  "user_id" uuid NOT NULL,
  "first_name" text NULL,
  "last_name" text NOT NULL,
  "email" text NULL,
  "phone" text NULL,
  "title" text NULL,
  "external_id" character varying NULL,
  "provider" character varying NULL,
  "provider_metadata" jsonb NULL,
  "created_at" timestamp NOT NULL DEFAULT now(),
  "updated_at" timestamp NOT NULL DEFAULT now(),
  "deleted_at" timestamp NULL,
  PRIMARY KEY ("id")
);
-- Create "field_definitions" table
CREATE TABLE "public"."field_definitions" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "entity_type" text NOT NULL,
  "key" text NOT NULL,
  "label" text NOT NULL,
  "data_type" text NOT NULL,
  "field_kind" text NULL,
  "provider" text NULL,
  "is_custom" boolean NOT NULL DEFAULT false,
  "is_required" boolean NOT NULL DEFAULT false,
  "picklist_values" jsonb NULL,
  "user_id" uuid NOT NULL,
  "created_at" timestamp NOT NULL DEFAULT now(),
  "updated_at" timestamp NOT NULL DEFAULT now(),
  "deleted_at" timestamp NULL,
  PRIMARY KEY ("id")
);
-- Create enum type "opportunity_contact_engagement_level"
CREATE TYPE "public"."opportunity_contact_engagement_level" AS ENUM ('active', 'passive', 'ghosting', 'unknown');
-- Create "sync_subscriptions" table
CREATE TABLE "public"."sync_subscriptions" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "integration_id" uuid NOT NULL,
  "adapter" text NOT NULL,
  "domain" text NOT NULL,
  "external_ref" text NULL,
  "enabled" boolean NOT NULL DEFAULT true,
  "config" jsonb NULL,
  "cursor" jsonb NULL,
  "last_sync_at" timestamp NULL,
  "created_at" timestamp NOT NULL DEFAULT now(),
  "updated_at" timestamp NOT NULL DEFAULT now(),
  PRIMARY KEY ("id")
);
-- Create "integrations" table
CREATE TABLE "public"."integrations" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "user_id" uuid NOT NULL,
  "provider" text NOT NULL,
  "external_account_id" text NULL,
  "access_token" text NOT NULL,
  "refresh_token" text NULL,
  "expires_at" timestamp NULL,
  "provider_metadata" jsonb NULL,
  "created_at" timestamp NOT NULL DEFAULT now(),
  "updated_at" timestamp NOT NULL DEFAULT now(),
  "deleted_at" timestamp NULL,
  PRIMARY KEY ("id")
);
-- Create "sync_runs" table
CREATE TABLE "public"."sync_runs" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "integration_id" uuid NULL,
  "subscription_id" uuid NULL,
  "provider" text NOT NULL,
  "direction" text NOT NULL,
  "action" text NOT NULL,
  "entity_type" text NULL,
  "status" text NOT NULL,
  "records_found" integer NOT NULL,
  "records_processed" integer NOT NULL,
  "cursor_before" jsonb NULL,
  "cursor_after" jsonb NULL,
  "duration_ms" integer NULL,
  "error" text NULL,
  "started_at" timestamp NOT NULL,
  "completed_at" timestamp NULL,
  PRIMARY KEY ("id")
);
-- Create "pipelines" table
CREATE TABLE "public"."pipelines" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "user_id" uuid NOT NULL,
  "name" text NOT NULL,
  "external_id" text NULL,
  "provider" text NULL,
  "is_default" boolean NULL DEFAULT false,
  "display_order" integer NULL,
  "created_at" timestamp NOT NULL DEFAULT now(),
  "updated_at" timestamp NOT NULL DEFAULT now(),
  "deleted_at" timestamp NULL,
  PRIMARY KEY ("id")
);
-- Create "stages" table
CREATE TABLE "public"."stages" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "user_id" uuid NOT NULL,
  "pipeline_id" uuid NOT NULL,
  "name" text NOT NULL,
  "external_id" text NULL,
  "canonical_state" text NULL,
  "display_order" integer NOT NULL,
  "is_closed" boolean NULL DEFAULT false,
  "is_won" boolean NULL DEFAULT false,
  "probability" numeric NULL,
  "created_at" timestamp NOT NULL DEFAULT now(),
  "updated_at" timestamp NOT NULL DEFAULT now(),
  "deleted_at" timestamp NULL,
  PRIMARY KEY ("id")
);
-- Create "sync_run_items" table
CREATE TABLE "public"."sync_run_items" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "sync_run_id" uuid NOT NULL,
  "entity_type" text NOT NULL,
  "external_id" text NOT NULL,
  "local_id" uuid NULL,
  "operation" text NOT NULL,
  "status" text NOT NULL,
  "changed_fields" jsonb NOT NULL,
  "title" text NULL,
  "error" text NULL,
  "created_at" timestamp NOT NULL,
  PRIMARY KEY ("id")
);
-- Create "opportunities" table
CREATE TABLE "public"."opportunities" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "account_id" uuid NULL,
  "user_id" uuid NOT NULL,
  "name" text NOT NULL,
  "stage_name" text NULL,
  "canonical_state" text NULL,
  "amount" numeric NULL,
  "currency" text NULL,
  "close_date" date NULL,
  "closed_at" timestamp NULL,
  "is_closed" boolean NOT NULL DEFAULT false,
  "is_won" boolean NOT NULL DEFAULT false,
  "owner_external_id" text NULL,
  "is_visible" boolean NOT NULL DEFAULT true,
  "external_id" character varying NULL,
  "provider" character varying NULL,
  "provider_metadata" jsonb NULL,
  "created_at" timestamp NOT NULL DEFAULT now(),
  "updated_at" timestamp NOT NULL DEFAULT now(),
  "deleted_at" timestamp NULL,
  PRIMARY KEY ("id")
);
-- Create "opportunity_contacts" table
CREATE TABLE "public"."opportunity_contacts" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "contact_id" uuid NOT NULL,
  "opportunity_id" uuid NOT NULL,
  "type" "public"."opportunity_contact_type" NOT NULL,
  "valid_from" date NULL,
  "valid_to" date NULL,
  "is_current" boolean NULL DEFAULT true,
  "source" "public"."opportunity_contact_source" NULL,
  "confidence" numeric(3,2) NULL,
  "is_primary" boolean NULL DEFAULT false,
  "engagement_level" "public"."opportunity_contact_engagement_level" NULL,
  "sentiment" "public"."opportunity_contact_sentiment" NULL,
  "external_id" text NULL,
  "created_at" timestamp NOT NULL DEFAULT now(),
  "updated_at" timestamp NOT NULL DEFAULT now(),
  PRIMARY KEY ("id"),
  CONSTRAINT "opportunity_contacts_contact_id_contacts_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."contacts" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT "opportunity_contacts_opportunity_id_opportunities_id_fk" FOREIGN KEY ("opportunity_id") REFERENCES "public"."opportunities" ("id") ON UPDATE NO ACTION ON DELETE RESTRICT
);
-- Create index "opportunity_contacts_unique_idx" to table: "opportunity_contacts"
CREATE UNIQUE INDEX "opportunity_contacts_unique_idx" ON "public"."opportunity_contacts" ("contact_id", "opportunity_id", "type", "valid_from");

-- EVENTS SUBSYSTEM (Phase A) — domain_events outbox table
CREATE TABLE "public"."domain_events" (
  "id" uuid NOT NULL,
  "type" text NOT NULL,
  "aggregate_id" text NOT NULL,
  "aggregate_type" text NOT NULL,
  "payload" jsonb NOT NULL,
  "occurred_at" timestamp WITH TIME ZONE NOT NULL,
  "processed_at" timestamp WITH TIME ZONE NULL,
  "status" text NOT NULL DEFAULT 'pending',
  "error" text NULL,
  "metadata" jsonb NULL,
  "pool" text NULL,
  "direction" text NULL,
  PRIMARY KEY ("id")
);
CREATE INDEX "idx_domain_events_status_occurred_at" ON "public"."domain_events" ("status", "occurred_at");
CREATE INDEX "idx_domain_events_aggregate" ON "public"."domain_events" ("aggregate_id", "aggregate_type");
CREATE INDEX "idx_domain_events_pool_status_occurred_at" ON "public"."domain_events" ("pool", "status", "occurred_at");
