# Dealbrain v2

Greenfield rebuild of Dealbrain on a domain-driven, hexagonal architecture. Built with [`@pattern-stack/codegen`](https://github.com/pattern-stack/codegen-patterns) (Clean-Lite-PS pipeline) on NestJS + Drizzle + PostgreSQL.

---

## Architecture at a glance

Four strict layers, unidirectional dependencies:

```
Controller → Use Case → Service → Repository → Database
                                        ↓
External Systems ← Adapters ← Ports ← Use Cases
```

- **Repository** — data access for a single table. Extends a family base class (`SyncedEntityRepository`, `MetadataEntityRepository`, etc.). No business logic.
- **Service** — DDD aggregate. Composes repositories. Mandatory API boundary — controllers/use cases never call repositories directly ([ADR-9](specs/2026-04-16-crm-sync-engine-overhaul.md)).
- **Use Case** — business workflow with side effects. Composes services. Emits events, calls external ports.
- **Controller** — thin REST adapter. Calls use cases only.

Canonical CRM triad is `account`, `contact`, `opportunity` (ADR-1), with a `opportunity_contact` junction carrying role + engagement metadata (ADR-6, ADR-11). Custom fields flow through EAV (`field_definition` + `field_value`), with dimension sets planned as a structured evolution (see [`specs/2026-04-16-eav-dimension-sets.md`](specs/2026-04-16-eav-dimension-sets.md)).

See [`CLAUDE.md`](CLAUDE.md) for the full architecture rules Claude follows in this repo, and [`specs/2026-04-16-crm-sync-engine-overhaul.md`](specs/2026-04-16-crm-sync-engine-overhaul.md) for the primary design document (ADR-1 through ADR-12, build-stack breakdown).

---

## Project layout

```
.
├── CLAUDE.md                       Architecture rules + codegen workflow for Claude
├── entities/                       Entity YAML → drives codegen
│   ├── account.yaml
│   ├── contact.yaml
│   ├── opportunity.yaml
│   ├── field_definition.yaml       EAV schema record
│   └── field_value.yaml            EAV cell
├── relationships/
│   └── opportunity_contact.yaml    Junction (role + temporal + sourced)
├── specs/                          Architecture specs and ADRs
├── docs/
│   ├── HANDOFF.md                  Start here when resuming work
│   ├── codegen-upstream-issues.md  Known bugs in @pattern-stack/codegen
│   └── dealbrain-domain-model.md   Domain model reference
├── src/
│   ├── main.ts                     NestJS bootstrap
│   ├── app.module.ts               Wires DatabaseModule + GENERATED_MODULES
│   ├── schema.ts                   Re-exports generated Drizzle schema
│   ├── modules/                    One folder per domain (codegen output)
│   │   └── <domain>/
│   │       ├── <name>.entity.ts        Drizzle table + relations
│   │       ├── <name>.repository.ts    Extends family base
│   │       ├── <name>.service.ts       DDD aggregate
│   │       ├── <name>.controller.ts    REST adapter
│   │       ├── <plural>.module.ts      NestJS wiring
│   │       ├── dto/                    Zod schemas (create/update/output)
│   │       └── use-cases/              Generated reads + hand-written writes
│   ├── generated/                  Auto-generated barrels (do not edit)
│   └── shared/                     Vendored codegen runtime + DatabaseModule
├── drizzle.config.ts               drizzle-kit config for schema push
└── codegen.config.yaml             @pattern-stack/codegen config
```

---

## Running locally

**Prereqs:** Docker, [Bun](https://bun.sh), [`@pattern-stack/codegen`](https://github.com/pattern-stack/codegen-patterns) installed globally (`bun add -g @pattern-stack/codegen`).

### 1. Install deps

```bash
bun install
```

### 2. Stand up Postgres

Isolated container on port `:54322` (keeps v1's Postgres on `:54321` untouched):

```bash
docker run -d --name dealbrain-v2-postgres \
  -p 54322:5432 \
  -e POSTGRES_PASSWORD=pass \
  -e POSTGRES_DB=dealbrain_v2 \
  postgres:16-alpine
```

On later boots: `docker start dealbrain-v2-postgres`.

### 3. Push schema

```bash
export DATABASE_URL=postgresql://postgres:pass@localhost:54322/dealbrain_v2
bunx drizzle-kit push --force
```

Creates the 6 tables: `accounts`, `contacts`, `opportunities`, `opportunity_contacts`, `field_definitions`, `field_values`.

### 4. Boot the app

```bash
bun src/main.ts
```

NestJS binds `:3000`. Smoke test:

```bash
for r in accounts contacts opportunities opportunity_contacts field_definitions field_values; do
  printf '%-24s ' "$r"; curl -s -o /dev/null -w "%{http_code}\n" "http://localhost:3000/$r"
done
```

All six should return `200` on a fresh DB.

---

## Codegen workflow

Entities live in `entities/`, junctions in `relationships/`. Regenerate:

```bash
codegen entity new --all --force           # regenerate all entity modules
codegen relationship new --all --force     # regenerate all junction modules
```

This writes to `src/modules/<plural>/` and refreshes `src/generated/modules.ts` + `src/generated/schema.ts`. Codegen never touches `src/app.module.ts` — it's user-owned after first init.

After entity changes, re-push the schema:

```bash
bunx drizzle-kit push --force
```

**Generated files you should not hand-edit:** anything in `src/modules/<plural>/` or `src/generated/`. Regeneration clobbers them. If you need custom behavior, add it via the YAML (new `queries:` entries, new fields, relationships) or write hand-authored files alongside the generated ones (new use cases, new services that compose generated ones).

See [`.claude/primitives/codegen/clean-lite-ps.md`](.claude/primitives/codegen/clean-lite-ps.md) for the full YAML reference.

---

## Current status (2026-04-18)

- ✅ 5 entities + 1 junction generated, schema pushed, app boots, all endpoints green
- ✅ EAV primitives (`field_definition` / `field_value`) in place
- 🟡 `src/shared/` contains hand-fixed workarounds for 7 upstream codegen bugs (see [`docs/codegen-upstream-issues.md`](docs/codegen-upstream-issues.md) — 6 PR-sized fixes committed locally in a sibling worktree, not yet pushed)
- ⏳ `CrmEntityRepository<T>` / `CrmEntityService<T>` (EAV dual-write base classes) — next
- ⏳ CRM sync pipeline (`ICrmPort`, Salesforce clients, `SyncCrmEntitiesUseCase`) — Stack 2 of the spec
- ⏳ No tests, no auth yet — intentional, see HANDOFF for rationale

Resume from [`docs/HANDOFF.md`](docs/HANDOFF.md) — it has the full state snapshot, the exact recovery commands, the upstream fix stack location, and the priority-ordered next-work queue.

---

## Related repos

- [`codegen-patterns`](https://github.com/pattern-stack/codegen-patterns) — template source of truth. This project tracks HEAD via a sibling checkout at `../codegen-patterns/`.
- [`agentic-patterns-ts`](https://github.com/pattern-stack/agentic-patterns) — agent framework (planned integration post-sync-engine).
- `dealbrain` (v1) — reference implementation. Not to be copied verbatim; patterns have evolved.
