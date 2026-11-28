-- Composite unique index for EAV current-cell upsert.
-- Companion to src/modules/field_values/field_value.entity.ts (uxCurrentCell).
-- Apply against fresh envs until drizzle-kit generate produces a real migration.
--
-- docker exec sales-patterns-postgres psql -U postgres -d sales_patterns \
--   -f /path/to/drizzle/migrations/manual/001_field_values_composite_unique.sql

CREATE UNIQUE INDEX IF NOT EXISTS field_values_entity_type_entity_id_field_def_id_uq
  ON field_values (entity_type, entity_id, field_definition_id);
