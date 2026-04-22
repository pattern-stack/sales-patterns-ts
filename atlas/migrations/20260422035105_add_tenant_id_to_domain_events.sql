-- Create enum type "bridge_delivery_status"
CREATE TYPE "bridge_delivery_status" AS ENUM ('pending', 'delivered', 'skipped', 'failed');
-- Modify "domain_events" table
ALTER TABLE "domain_events" ADD COLUMN "tenant_id" text NULL;
-- Create "bridge_delivery" table
CREATE TABLE "bridge_delivery" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "event_id" uuid NOT NULL,
  "trigger_id" text NOT NULL,
  "wrapper_run_id" uuid NULL,
  "user_run_id" uuid NULL,
  "status" "bridge_delivery_status" NOT NULL DEFAULT 'pending',
  "skip_reason" text NULL,
  "error" jsonb NULL,
  "tenant_id" text NULL,
  "attempted_at" timestamptz NOT NULL DEFAULT now(),
  "delivered_at" timestamptz NULL,
  PRIMARY KEY ("id"),
  CONSTRAINT "uq_bridge_delivery_event_trigger" UNIQUE ("event_id", "trigger_id"),
  CONSTRAINT "bridge_delivery_event_id_fkey" FOREIGN KEY ("event_id") REFERENCES "domain_events" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "bridge_delivery_user_run_id_fkey" FOREIGN KEY ("user_run_id") REFERENCES "job_run" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION,
  CONSTRAINT "bridge_delivery_wrapper_run_id_fkey" FOREIGN KEY ("wrapper_run_id") REFERENCES "job_run" ("id") ON UPDATE NO ACTION ON DELETE NO ACTION
);
-- Create index "idx_bridge_delivery_event" to table: "bridge_delivery"
CREATE INDEX "idx_bridge_delivery_event" ON "bridge_delivery" ("event_id");
-- Create index "idx_bridge_delivery_status" to table: "bridge_delivery"
CREATE INDEX "idx_bridge_delivery_status" ON "bridge_delivery" ("status") WHERE (status = ANY (ARRAY['pending'::bridge_delivery_status, 'failed'::bridge_delivery_status]));
-- Create index "idx_bridge_delivery_user_run" to table: "bridge_delivery"
CREATE INDEX "idx_bridge_delivery_user_run" ON "bridge_delivery" ("user_run_id") WHERE (user_run_id IS NOT NULL);
