-- Create enum type "job_collision_mode"
CREATE TYPE "job_collision_mode" AS ENUM ('queue', 'reject', 'replace');
-- Create enum type "job_run_status"
CREATE TYPE "job_run_status" AS ENUM ('pending', 'running', 'waiting', 'completed', 'failed', 'timed_out', 'canceled');
-- Create enum type "job_step_kind"
CREATE TYPE "job_step_kind" AS ENUM ('task');
-- Create enum type "job_step_status"
CREATE TYPE "job_step_status" AS ENUM ('pending', 'running', 'completed', 'failed', 'skipped');
-- Create enum type "job_parent_close_policy"
CREATE TYPE "job_parent_close_policy" AS ENUM ('terminate', 'cancel', 'abandon');
-- Create enum type "job_replay_from"
CREATE TYPE "job_replay_from" AS ENUM ('scratch', 'last_step', 'last_checkpoint');
-- Create enum type "job_trigger_source"
CREATE TYPE "job_trigger_source" AS ENUM ('manual', 'schedule', 'event', 'parent');
-- Create enum type "job_wait_kind"
CREATE TYPE "job_wait_kind" AS ENUM ('signal');
-- Create "job" table
CREATE TABLE "job" (
  "type" text NOT NULL,
  "version" integer NOT NULL DEFAULT 1,
  "pool" text NOT NULL,
  "scope_entity_type" text NULL,
  "retry_policy" jsonb NOT NULL,
  "timeout_ms" integer NULL,
  "concurrency_key_template" text NULL,
  "collision_mode" "job_collision_mode" NOT NULL DEFAULT 'queue',
  "dedupe_key_template" text NULL,
  "dedupe_window_ms" integer NULL,
  "priority_default" integer NOT NULL DEFAULT 0,
  "replay_from" "job_replay_from" NOT NULL DEFAULT 'last_checkpoint',
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY ("type")
);
-- Create "job_run" table
CREATE TABLE "job_run" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "job_type" text NOT NULL,
  "job_version" integer NOT NULL,
  "parent_run_id" uuid NULL,
  "root_run_id" uuid NOT NULL,
  "parent_close_policy" "job_parent_close_policy" NOT NULL DEFAULT 'terminate',
  "scope_entity_type" text NULL,
  "scope_entity_id" text NULL,
  "tenant_id" text NULL,
  "tags" jsonb NOT NULL DEFAULT '{}',
  "pool" text NOT NULL,
  "priority" integer NOT NULL DEFAULT 0,
  "concurrency_key" text NULL,
  "dedupe_key" text NULL,
  "status" "job_run_status" NOT NULL DEFAULT 'pending',
  "input" jsonb NOT NULL,
  "output" jsonb NULL,
  "error" jsonb NULL,
  "trigger_source" "job_trigger_source" NOT NULL,
  "trigger_ref" text NULL,
  "run_at" timestamptz NOT NULL DEFAULT now(),
  "started_at" timestamptz NULL,
  "finished_at" timestamptz NULL,
  "claimed_at" timestamptz NULL,
  "attempts" integer NOT NULL DEFAULT 0,
  "wait_kind" "job_wait_kind" NULL,
  "resume_token" text NULL,
  "wait_deadline" timestamptz NULL,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY ("id")
);
-- Create index "idx_job_run_claim" to table: "job_run"
CREATE INDEX "idx_job_run_claim" ON "job_run" ("status", "pool", "run_at");
-- Create index "idx_job_run_concurrency" to table: "job_run"
CREATE INDEX "idx_job_run_concurrency" ON "job_run" ("concurrency_key") WHERE ((concurrency_key IS NOT NULL) AND (status = ANY (ARRAY['pending'::job_run_status, 'running'::job_run_status])));
-- Create index "idx_job_run_dedupe" to table: "job_run"
CREATE INDEX "idx_job_run_dedupe" ON "job_run" ("job_type", "dedupe_key") WHERE (dedupe_key IS NOT NULL);
-- Create index "idx_job_run_root" to table: "job_run"
CREATE INDEX "idx_job_run_root" ON "job_run" ("root_run_id");
-- Create index "idx_job_run_scope" to table: "job_run"
CREATE INDEX "idx_job_run_scope" ON "job_run" ("scope_entity_type", "scope_entity_id");
-- Create "job_step" table
CREATE TABLE "job_step" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "job_run_id" uuid NOT NULL,
  "step_id" text NOT NULL,
  "kind" "job_step_kind" NOT NULL DEFAULT 'task',
  "seq" integer NOT NULL,
  "status" "job_step_status" NOT NULL DEFAULT 'pending',
  "input" jsonb NULL,
  "output" jsonb NULL,
  "error" jsonb NULL,
  "attempts" integer NOT NULL DEFAULT 0,
  "started_at" timestamptz NULL,
  "finished_at" timestamptz NULL,
  PRIMARY KEY ("id")
);
-- Create index "idx_job_step_run_step" to table: "job_step"
CREATE UNIQUE INDEX "idx_job_step_run_step" ON "job_step" ("job_run_id", "step_id");
-- Create index "idx_job_step_timeline" to table: "job_step"
CREATE INDEX "idx_job_step_timeline" ON "job_step" ("job_run_id", "seq");
