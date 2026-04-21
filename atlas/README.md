# Atlas migrations

Atlas (https://atlasgo.io) is the migration tool for this repo. Adopted
2026-04-21 alongside the upstream `@pattern-stack/codegen` Events + Jobs
subsystem rollout — both subsystems require Atlas-managed migrations.

## What's here

```
atlas/
├── atlas.hcl                            # Config — desired-state src + dev URL + target URL
├── baseline-from-db.sql                 # Current desired schema (intermediate, see "Drizzle integration")
├── migrations/
│   ├── 20260421034907_baseline.sql      # Initial baseline migration (matches current live DB)
│   └── atlas.sum                        # Integrity manifest — DO NOT EDIT BY HAND
└── README.md                            # This file
```

## Workflows

### Add or change a table

1. Edit the source schema (Drizzle entity files under `src/modules/<name>/<name>.entity.ts` — generated from `entities/*.yaml` via `pts codegen gen-all`).
2. Refresh `atlas/baseline-from-db.sql` from the new desired state. Quick path during transition: edit the file by hand to add the new table block, OR re-introspect after applying via `drizzle-kit push` (NOT recommended long-term).
3. `atlas migrate diff <name> -c file://atlas/atlas.hcl --env local` → generates timestamped migration in `atlas/migrations/`.
4. Review the generated SQL.
5. Apply: `atlas migrate apply -c file://atlas/atlas.hcl --env local`.

### Apply existing migrations to a new environment

```
atlas migrate apply -c file://atlas/atlas.hcl --env local
```

For a DB that already has the schema (existing dev environments):
```
atlas migrate apply --baseline 20260421034907 -c file://atlas/atlas.hcl --env local
```

### Verify integrity

```
atlas migrate validate -c file://atlas/atlas.hcl --env local
```

If `atlas.sum` is stale (e.g., after manually deleting/editing migration files):
```
atlas migrate hash -c file://atlas/atlas.hcl --env local
```

## Drizzle integration (still TBD — current state is intermediate)

For now: `baseline-from-db.sql` is hand-maintained / regenerated via
`atlas schema inspect` against the live DB. This works for the spike but
is not the long-term workflow.

**Long-term plan:** point Atlas's `src` at a Drizzle-generated schema
SQL file via the documented [Atlas Drizzle integration](https://atlasgo.io/guides/orms/drizzle):

```hcl
src = "ext://drizzle/?schemaPath=./src/schema.ts"
```

Or run `drizzle-kit generate` first and use the resulting SQL as `src`.
Either way, the chain becomes:

```
entities/*.yaml  →  pts codegen gen-all  →  src/modules/*/<entity>.entity.ts (Drizzle defs)
                                          →  src/schema.ts (barrel)
                                          →  drizzle-kit generate
                                          →  atlas/desired.sql  (Atlas src)
                                          →  atlas migrate diff
                                          →  atlas/migrations/*.sql
                                          →  atlas migrate apply
                                          →  Postgres
```

**Decision deferred to Phase A:** which integration mechanism to use
(`ext://drizzle/` vs intermediate SQL file). Test both, pick whichever is
less brittle.

## Known limitations / Atlas surprises

1. **`atlas migrate lint` is Pro/login-only since v0.38.** Free CLI
   retains diff/apply/validate/hash but loses destructive-change linting.
   Workarounds: `atlas login` (free signup, sends data to Ariga), or use
   [squawk](https://github.com/sbdchd/squawk) as a separate Postgres
   linter.

2. **Triggers, functions, stored procedures** — Atlas free CE doesn't
   inspect or migrate these. We don't have any today; revisit if we add
   them.

3. **Schema source path** is resolved relative to cwd (project root),
   not the config file location. Config uses `file://atlas/baseline-from-db.sql`,
   not `file://baseline-from-db.sql`.

4. **Dev DB requires Docker** (or a separate Postgres URL). The spike used
   `docker://postgres/15/dev` — Atlas spins up an ephemeral container per
   diff. Slow first run (image pull), fast subsequent runs.
