-- Create "domain_events" table
CREATE TABLE "domain_events" (
  "id" uuid NOT NULL,
  "type" text NOT NULL,
  "aggregate_id" text NOT NULL,
  "aggregate_type" text NOT NULL,
  "payload" jsonb NOT NULL,
  "occurred_at" timestamptz NOT NULL,
  "processed_at" timestamptz NULL,
  "status" text NOT NULL DEFAULT 'pending',
  "error" text NULL,
  "metadata" jsonb NULL,
  "pool" text NULL,
  "direction" text NULL,
  PRIMARY KEY ("id")
);
-- Create index "idx_domain_events_aggregate" to table: "domain_events"
CREATE INDEX "idx_domain_events_aggregate" ON "domain_events" ("aggregate_id", "aggregate_type");
-- Create index "idx_domain_events_pool_status_occurred_at" to table: "domain_events"
CREATE INDEX "idx_domain_events_pool_status_occurred_at" ON "domain_events" ("pool", "status", "occurred_at");
-- Create index "idx_domain_events_status_occurred_at" to table: "domain_events"
CREATE INDEX "idx_domain_events_status_occurred_at" ON "domain_events" ("status", "occurred_at");
