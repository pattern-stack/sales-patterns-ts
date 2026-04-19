CREATE TABLE "sync_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"integration_id" uuid,
	"subscription_id" uuid,
	"provider" text NOT NULL,
	"direction" text NOT NULL,
	"action" text NOT NULL,
	"entity_type" text,
	"status" text NOT NULL,
	"records_found" integer NOT NULL,
	"records_processed" integer NOT NULL,
	"cursor_before" jsonb,
	"cursor_after" jsonb,
	"duration_ms" integer,
	"error" text,
	"started_at" timestamp NOT NULL,
	"completed_at" timestamp
);
--> statement-breakpoint
CREATE TABLE "sync_run_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"sync_run_id" uuid NOT NULL,
	"entity_type" text NOT NULL,
	"external_id" text NOT NULL,
	"local_id" uuid,
	"operation" text NOT NULL,
	"status" text NOT NULL,
	"changed_fields" jsonb NOT NULL,
	"title" text,
	"error" text,
	"created_at" timestamp NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sync_subscriptions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"integration_id" uuid NOT NULL,
	"adapter" text NOT NULL,
	"domain" text NOT NULL,
	"external_ref" text,
	"enabled" boolean DEFAULT true NOT NULL,
	"config" jsonb,
	"cursor" jsonb,
	"last_sync_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
ALTER TABLE sync_runs ADD CONSTRAINT sync_runs_integration_id_fk FOREIGN KEY (integration_id) REFERENCES integrations(id) ON DELETE SET NULL;
ALTER TABLE sync_runs ADD CONSTRAINT sync_runs_subscription_id_fk FOREIGN KEY (subscription_id) REFERENCES sync_subscriptions(id) ON DELETE SET NULL;
ALTER TABLE sync_run_items ADD CONSTRAINT sync_run_items_sync_run_id_fk FOREIGN KEY (sync_run_id) REFERENCES sync_runs(id) ON DELETE CASCADE;
ALTER TABLE sync_subscriptions ADD CONSTRAINT sync_subscriptions_integration_id_fk FOREIGN KEY (integration_id) REFERENCES integrations(id) ON DELETE CASCADE;
CREATE UNIQUE INDEX sync_subscriptions_scope_uq ON sync_subscriptions (integration_id, adapter, domain, COALESCE(external_ref, ''));
CREATE INDEX sync_runs_integration_idx ON sync_runs (integration_id);
CREATE INDEX sync_runs_status_idx ON sync_runs (status);
CREATE INDEX sync_runs_started_at_idx ON sync_runs (started_at);
CREATE INDEX sync_run_items_run_idx ON sync_run_items (sync_run_id);
CREATE INDEX sync_run_items_external_idx ON sync_run_items (external_id);
CREATE INDEX sync_run_items_entity_external_idx ON sync_run_items (entity_type, external_id);
CREATE INDEX sync_subscriptions_integration_idx ON sync_subscriptions (integration_id);
