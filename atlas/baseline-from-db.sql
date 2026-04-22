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
  "tenant_id" text NULL,
  PRIMARY KEY ("id")
);
CREATE INDEX "idx_domain_events_status_occurred_at" ON "public"."domain_events" ("status", "occurred_at");
CREATE INDEX "idx_domain_events_aggregate" ON "public"."domain_events" ("aggregate_id", "aggregate_type");
CREATE INDEX "idx_domain_events_pool_status_occurred_at" ON "public"."domain_events" ("pool", "status", "occurred_at");

-- JOBS SUBSYSTEM (Phase B) — ADR-022 job orchestration tables
CREATE TYPE "public"."job_collision_mode" AS ENUM('queue', 'reject', 'replace');

CREATE TYPE "public"."job_run_status" AS ENUM('pending', 'running', 'waiting', 'completed', 'failed', 'timed_out', 'canceled');

CREATE TYPE "public"."job_step_kind" AS ENUM('task');

CREATE TYPE "public"."job_step_status" AS ENUM('pending', 'running', 'completed', 'failed', 'skipped');

CREATE TYPE "public"."job_parent_close_policy" AS ENUM('terminate', 'cancel', 'abandon');

CREATE TYPE "public"."job_replay_from" AS ENUM('scratch', 'last_step', 'last_checkpoint');

CREATE TYPE "public"."job_trigger_source" AS ENUM('manual', 'schedule', 'event', 'parent');

CREATE TYPE "public"."job_wait_kind" AS ENUM('signal');

CREATE TABLE "job_run" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"job_type" text NOT NULL,
	"job_version" integer NOT NULL,
	"parent_run_id" uuid,
	"root_run_id" uuid NOT NULL,
	"parent_close_policy" "job_parent_close_policy" DEFAULT 'terminate' NOT NULL,
	"scope_entity_type" text,
	"scope_entity_id" text,
	"tenant_id" text,
	"tags" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"pool" text NOT NULL,
	"priority" integer DEFAULT 0 NOT NULL,
	"concurrency_key" text,
	"dedupe_key" text,
	"status" "job_run_status" DEFAULT 'pending' NOT NULL,
	"input" jsonb NOT NULL,
	"output" jsonb,
	"error" jsonb,
	"trigger_source" "job_trigger_source" NOT NULL,
	"trigger_ref" text,
	"run_at" timestamp with time zone DEFAULT now() NOT NULL,
	"started_at" timestamp with time zone,
	"finished_at" timestamp with time zone,
	"claimed_at" timestamp with time zone,
	"attempts" integer DEFAULT 0 NOT NULL,
	"wait_kind" "job_wait_kind",
	"resume_token" text,
	"wait_deadline" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "job_step" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"job_run_id" uuid NOT NULL,
	"step_id" text NOT NULL,
	"kind" "job_step_kind" DEFAULT 'task' NOT NULL,
	"seq" integer NOT NULL,
	"status" "job_step_status" DEFAULT 'pending' NOT NULL,
	"input" jsonb,
	"output" jsonb,
	"error" jsonb,
	"attempts" integer DEFAULT 0 NOT NULL,
	"started_at" timestamp with time zone,
	"finished_at" timestamp with time zone
);

CREATE TABLE "job" (
	"type" text PRIMARY KEY NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"pool" text NOT NULL,
	"scope_entity_type" text,
	"retry_policy" jsonb NOT NULL,
	"timeout_ms" integer,
	"concurrency_key_template" text,
	"collision_mode" "job_collision_mode" DEFAULT 'queue' NOT NULL,
	"dedupe_key_template" text,
	"dedupe_window_ms" integer,
	"priority_default" integer DEFAULT 0 NOT NULL,
	"replay_from" "job_replay_from" DEFAULT 'last_checkpoint' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE INDEX "idx_job_run_claim" ON "job_run" USING btree ("status","pool","run_at");

CREATE INDEX "idx_job_run_root" ON "job_run" USING btree ("root_run_id");

CREATE INDEX "idx_job_run_scope" ON "job_run" USING btree ("scope_entity_type","scope_entity_id");

CREATE INDEX "idx_job_run_dedupe" ON "job_run" USING btree ("job_type","dedupe_key") WHERE "job_run"."dedupe_key" IS NOT NULL;

CREATE INDEX "idx_job_run_concurrency" ON "job_run" USING btree ("concurrency_key") WHERE "job_run"."concurrency_key" IS NOT NULL AND "job_run"."status" IN ('pending','running');

CREATE UNIQUE INDEX "idx_job_step_run_step" ON "job_step" USING btree ("job_run_id","step_id");

CREATE INDEX "idx_job_step_timeline" ON "job_step" USING btree ("job_run_id","seq");

-- BRIDGE SUBSYSTEM (Phase A) — bridge_delivery idempotency ledger (ADR-023)
CREATE TYPE "public"."bridge_delivery_status" AS ENUM('pending', 'delivered', 'skipped', 'failed');

CREATE TABLE "public"."bridge_delivery" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "event_id" uuid NOT NULL REFERENCES "public"."domain_events"("id"),
  "trigger_id" text NOT NULL,
  "wrapper_run_id" uuid NULL REFERENCES "public"."job_run"("id"),
  "user_run_id" uuid NULL REFERENCES "public"."job_run"("id"),
  "status" "public"."bridge_delivery_status" NOT NULL DEFAULT 'pending',
  "skip_reason" text NULL,
  "error" jsonb NULL,
  "tenant_id" text NULL,
  "attempted_at" timestamp WITH TIME ZONE NOT NULL DEFAULT now(),
  "delivered_at" timestamp WITH TIME ZONE NULL,
  PRIMARY KEY ("id"),
  CONSTRAINT "uq_bridge_delivery_event_trigger" UNIQUE ("event_id", "trigger_id")
);
CREATE INDEX "idx_bridge_delivery_event" ON "public"."bridge_delivery" ("event_id");
CREATE INDEX "idx_bridge_delivery_status" ON "public"."bridge_delivery" ("status") WHERE "status" IN ('pending', 'failed');
CREATE INDEX "idx_bridge_delivery_user_run" ON "public"."bridge_delivery" ("user_run_id") WHERE "user_run_id" IS NOT NULL;
