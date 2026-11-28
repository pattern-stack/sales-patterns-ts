// Atlas spike config — proof of concept for adopting Atlas as the migration tool.
// Source-of-truth schema is currently the live DB (post-codegen + drizzle-kit push).
// Going forward, src should point at a Drizzle-generated schema.sql so codegen → Drizzle
// → Atlas is a clean chain.

env "local" {
  // Desired-state schema. For the spike: snapshot of the current live DB.
  src = "file://atlas/baseline-from-db.sql"

  // Target DB (the actual local Postgres on port 6432).
  url = "postgresql://sales-patterns:password@localhost:6432/sales-patterns?sslmode=disable"

  // Ephemeral dev DB Atlas spins up to compute diffs in isolation.
  dev = "docker://postgres/15/dev?search_path=public"

  migration {
    dir = "file://atlas/migrations"
  }
}

env "from_atlas_dir" {
  // Convenience env when running atlas commands from inside atlas/.
  src = "file://baseline-from-db.sql"
  url = "postgresql://sales-patterns:password@localhost:6432/sales-patterns?sslmode=disable"
  dev = "docker://postgres/15/dev?search_path=public"
  migration {
    dir = "file://migrations"
  }
}
