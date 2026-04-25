-- Sync engine tables — companion to the codegen-generated drizzle schema.
-- Adds FK constraints and the functional unique index that drizzle-kit can't
-- infer from the entity YAMLs (functional COALESCE expression in the unique
-- target).
--
-- Idempotent: tables created by drizzle-kit push from src/schema.ts; this file
-- backfills the constraints/indexes drizzle-kit doesn't generate. Safe to
-- re-run; CREATE INDEX uses IF NOT EXISTS, FK creation is gated by DO blocks.
--
-- Apply against fresh envs until manual/ migrations have an automated runner
-- (see docs/phase0-baseline.md → out-of-scope follow-ups).
--
--   psql "$DATABASE_URL" -f drizzle/migrations/manual/002_sync_engine_tables.sql

BEGIN;

-- Functional unique index — required by CrmSubscriptionSeeder's INSERT ... ON
-- CONFLICT against (integration_id, adapter, domain, COALESCE(external_ref, '')).
-- COALESCE makes NULL external_ref distinct-from-NULL so a single seed row per
-- (integration, adapter, domain) tuple is enforced even when external_ref is
-- NULL (the common case).
CREATE UNIQUE INDEX IF NOT EXISTS sync_subscriptions_scope_uq
  ON sync_subscriptions (integration_id, adapter, domain, COALESCE(external_ref, ''));

-- FK constraints. Postgres ALTER TABLE ADD CONSTRAINT does not support
-- IF NOT EXISTS for FKs, so each is wrapped in a DO block.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'sync_runs_integration_id_fk') THEN
    ALTER TABLE sync_runs ADD CONSTRAINT sync_runs_integration_id_fk
      FOREIGN KEY (integration_id) REFERENCES integrations(id) ON DELETE SET NULL;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'sync_runs_subscription_id_fk') THEN
    ALTER TABLE sync_runs ADD CONSTRAINT sync_runs_subscription_id_fk
      FOREIGN KEY (subscription_id) REFERENCES sync_subscriptions(id) ON DELETE SET NULL;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'sync_run_items_sync_run_id_fk') THEN
    ALTER TABLE sync_run_items ADD CONSTRAINT sync_run_items_sync_run_id_fk
      FOREIGN KEY (sync_run_id) REFERENCES sync_runs(id) ON DELETE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'sync_subscriptions_integration_id_fk') THEN
    ALTER TABLE sync_subscriptions ADD CONSTRAINT sync_subscriptions_integration_id_fk
      FOREIGN KEY (integration_id) REFERENCES integrations(id) ON DELETE CASCADE;
  END IF;
END $$;

-- Performance indexes (idempotent)
CREATE INDEX IF NOT EXISTS sync_runs_integration_idx ON sync_runs (integration_id);
CREATE INDEX IF NOT EXISTS sync_runs_status_idx ON sync_runs (status);
CREATE INDEX IF NOT EXISTS sync_runs_started_at_idx ON sync_runs (started_at);
CREATE INDEX IF NOT EXISTS sync_run_items_run_idx ON sync_run_items (sync_run_id);
CREATE INDEX IF NOT EXISTS sync_run_items_external_idx ON sync_run_items (external_id);
CREATE INDEX IF NOT EXISTS sync_run_items_entity_external_idx ON sync_run_items (entity_type, external_id);
CREATE INDEX IF NOT EXISTS sync_subscriptions_integration_idx ON sync_subscriptions (integration_id);

COMMIT;
