# Sales Patterns 2 

Greenfield CRM built on a domain-driven, hexagonal architecture. NestJS + Drizzle + PostgreSQL, driven by [`@pattern-stack/codegen`](https://github.com/pattern-stack/codegen-patterns) (Clean-Lite-PS pipeline).

---

## What's in here

End-to-end CRM sync engine, production-shaped:

- **Canonical domain layer** — `opportunity`, `account`, `contact` (ADR-1); `opportunity_contact` junction with role + temporal + sourced metadata (ADR-11); stages + pipelines + record types as first-class reference entities (ADR-2).
- **EAV custom-fields** — flat `field_definition` + `field_value` today, with `eav: true` codegen flag emitting paired reads (`findByIdWithFields` / `listWithFields`) and transactional compound-write use cases automatically. Dual-write lives in use cases composing entity service + `FieldValueService` per ADR-13 (revised).
- **CRM Sync Engine v2** — `ICrmPort` hexagonal interface; `SalesforceCrmAdapter` built on jsforce; graph-based `SyncCrmEntitiesUseCase` with topological sort + FK resolution; compound cursor via `ISyncSubscriptionStore`; loopback fingerprint suppression; schema sync (fields / stages / record types / picklists).
- **OAuth + credential storage (Stack D)** — `integrations` entity with AES-256-GCM encrypted tokens; real `SalesforceAuthStrategy` that refreshes on expiry; `/crm/oauth/salesforce/start` + `/callback` with single-use CSRF state; env-gated fallback to `StubAuthStrategy` for dev without SFDC creds.
- **Generated write + read surface** — `POST/PATCH/DELETE` on CRM entities; filtered/paginated search routes; 404 on GET after soft-delete; Zod runtime validation via `ZodValidationPipe`; Swagger UI at `/docs`.

---

## Architecture at a glance

Four strict layers, unidirectional dependencies:

```
Controller → Use Case → Service → Repository → Database
                                        ↓
External Systems ← Adapters ← Ports ← Use Cases
```

Layer rules (aligned with codegen-patterns ADR-003 + ADR-004):

- **Repository** — single table. Extends a family base class. No business logic.
- **Service** — DDD aggregate. May read any repo (cross-domain reads OK). May call same-domain services. **May NOT write cross-domain.** Mandatory API boundary.
- **Use Case** — workflow with side effects. Composes multiple services, owns the transaction for cross-domain writes, emits events, calls external ports.
- **Controller** — thin REST adapter. Calls use cases only.

**Cross-domain write pattern** (EAV, junctions, sync): use case composes `ServiceA + ServiceB`, opens one `db.transaction`, passes the same `tx` handle to each service method. Atomicity from the shared transaction; each service still writes only its own domain.

See [`CLAUDE.md`](CLAUDE.md) for full rules, [`specs/2026-04-16-crm-sync-engine-overhaul.md`](specs/2026-04-16-crm-sync-engine-overhaul.md) for the primary design doc (ADR-1 through ADR-12), and [`specs/2026-04-18-adr-13-14-eav-and-patterns.md`](specs/2026-04-18-adr-13-14-eav-and-patterns.md) for the revised EAV layering (ADR-13).

---

## Project layout

```
.
├── CLAUDE.md                          Architecture rules + codegen workflow
├── entities/                          Entity YAML → drives codegen (9 entities)
│   ├── account.yaml / contact.yaml / opportunity.yaml   CRM triad (eav: true)
│   ├── field_definition.yaml / field_value.yaml         EAV primitives
│   ├── integration.yaml                                  OAuth credentials (encrypted)
│   └── pipeline.yaml / stage.yaml / record_type.yaml    Schema sync targets
├── relationships/
│   └── opportunity_contact.yaml       Junction (role + temporal + sourced)
├── specs/                             Architecture specs and ADRs
├── docs/
│   ├── HANDOFF.md                     Resume-here state snapshot
│   ├── b8-smoke-recipe.md             OAuth + sync end-to-end verification
│   ├── post-crm-sync-followups.md     Deferred work queue
│   └── hand-extended-generated-files.md  Registry of files extended after codegen
├── src/
│   ├── main.ts                        NestJS bootstrap + Swagger at /docs
│   ├── app.module.ts                  Wires DatabaseModule + GENERATED_MODULES + CrmModule + SearchModule + CryptoModule
│   ├── modules/
│   │   ├── <domain>/                  Codegen output per entity
│   │   ├── crm/                       Sync engine (ports, adapters, use cases, wiring)
│   │   └── search/                    Thin search controllers per entity
│   └── shared/                        Vendored runtime + eav-helpers + ZodValidationPipe + crypto
├── tests/e2e/                         TestContainers integration tests (env-gated)
├── drizzle.config.ts
└── codegen.config.yaml
```

---

## Running locally

**Prereqs:** Docker, [Bun](https://bun.sh).

### 1. Install deps

```bash
bun install
```

### 2. Start Postgres

```bash
docker run -d --name sales-patterns-postgres \
  -p 54322:5432 \
  -e POSTGRES_PASSWORD=pass \
  -e POSTGRES_DB=sales_patterns \
  postgres:16-alpine
```

On later boots: `docker start sales-patterns-postgres`.

### 3. Push schema

```bash
export DATABASE_URL=postgresql://postgres:pass@localhost:54322/sales_patterns
bunx drizzle-kit push --force
```

Creates 9 tables: `accounts`, `contacts`, `opportunities`, `opportunity_contacts`, `field_definitions`, `field_values`, `integrations`, `pipelines`, `stages`, `record_types`.

### 4. Environment

Minimum `.env` for boot:

```env
DATABASE_URL=postgresql://postgres:pass@localhost:54322/sales_patterns
TOKEN_ENCRYPTION_KEY=<32-byte base64 — generate with: openssl rand -base64 32>
```

Optional for real Salesforce OAuth (otherwise falls back to `StubAuthStrategy`):

```env
SALESFORCE_CLIENT_ID=...
SALESFORCE_CLIENT_SECRET=...
SALESFORCE_AUTH_DOMAIN=login.salesforce.com         # or test.salesforce.com for sandbox
SALESFORCE_REDIRECT_URI=http://localhost:3000/crm/oauth/salesforce/callback
CRM_OAUTH_SUCCESS_REDIRECT=http://localhost:3000/
```

### 5. Boot

```bash
bun src/main.ts
```

- API at `http://localhost:3000`
- Swagger UI at `http://localhost:3000/docs`

### 6. Test the feature set

```bash
# Generated reads
curl http://localhost:3000/opportunities | jq
curl http://localhost:3000/opportunities/00000000-0000-0000-0000-000000000001/with-fields | jq

# Filtered search (PR #54)
curl "http://localhost:3000/opportunities/search?canonicalState=negotiating&limit=5" | jq

# Compound write with EAV dual-write
curl -X POST http://localhost:3000/opportunities \
  -H 'Content-Type: application/json' \
  -d '{
    "userId": "11111111-1111-1111-1111-111111111111",
    "accountId": "a0000000-0000-0000-0000-000000000001",
    "name": "Test Deal",
    "fields": { "next_steps": "schedule demo" }
  }' | jq

# Zod runtime validation (PR #54) — expect 422 Unprocessable Entity
curl -i -X POST http://localhost:3000/accounts \
  -H 'Content-Type: application/json' \
  -d '{ "name": 123, "userId": "not-a-uuid" }'

# Soft-delete returns 404 on subsequent GET (PR #54)
curl -X DELETE http://localhost:3000/opportunities/<id>
curl -i http://localhost:3000/opportunities/<id>   # → 404

# Integration storage (Stack D)
curl http://localhost:3000/integrations | jq

# OAuth flow (requires SFDC env vars)
open "http://localhost:3000/crm/oauth/salesforce/start?userId=11111111-1111-1111-1111-111111111111"
```

Seed data (3 accounts, 5 contacts, 4 opportunities, 6 junctions, 5 field defs, 7 field values) lives on user_id `11111111-1111-1111-1111-111111111111`. See `/tmp/seed.sql` or the initial session transcript.

---

## Codegen workflow

Entities in `entities/`, junctions in `relationships/`. Regenerate:

```bash
codegen entity new --all --force           # regenerate all entity modules
codegen relationship new --all --force     # regenerate all junction modules
```

Barrels auto-update (`src/generated/modules.ts`, `src/generated/schema.ts`). Codegen never touches `src/app.module.ts`.

After entity changes, re-push schema:

```bash
bunx drizzle-kit push --force
```

### YAML flags this project uses

Per-entity:
- `eav: true` — emit paired read methods (`findByIdWithFields`, `listWithFields`) + transactional compound-write use cases splitting `{ fields, ...core }`
- `eav_value_table: true` + `eav_definition_table: '<entity_name>'` — mark an entity as the EAV value table; codegen emits `upsertCurrentValues`, `upsertFieldsTransactional`, `findMergedByEntity` directly into the generated service
- `generate: { writes: false }` — opt out of POST/PATCH/DELETE generation for internal-only entities

Per-entity `queries:` block:
```yaml
queries:
  - by: [user_id, account_id]          # → FindContactByUserIdAndAccountIdUseCase
    unique: false
  - name: search                        # → SearchContactsUseCase + GET /contacts/search
    filters: [userId, accountId, email]
    search: name                        # ilike on the given column
    paginate: true                      # { items, total, limit, offset }
```

See [`.claude/primitives/codegen/clean-lite-ps.md`](.claude/primitives/codegen/clean-lite-ps.md) for the full reference.

### Files NOT to hand-edit

Anything in `src/modules/<plural>/` or `src/generated/` — regeneration clobbers them. Add behavior via:
- New `queries:` entries in the YAML
- New fields / relationships / behaviors in the YAML
- New hand-authored use cases / services next to the generated ones (e.g., `opportunity-search.controller.ts` alongside the generated `opportunity.controller.ts`)
- Hand extensions to a generated file (tracked in `docs/hand-extended-generated-files.md`, banner-marked at the top of the file)

---

## Testing

### Unit / integration

```bash
bun test
```

117 tests on main. No env setup required.

### End-to-end (TestContainers, env-gated)

```bash
CRM_E2E_DATABASE_URL=postgresql://postgres:pass@localhost:54322/sales_patterns_e2e \
bun test tests/e2e/
```

Mocks SFDC via jsforce connectionFactory, asserts full sync cycle lands opportunities + field_values + stages correctly.

### Type + boot checks

```bash
bun run typecheck
bun run --env-file=.env scripts/boot-check.ts    # NestFactory boot + DI resolution
```

---

## Current status (2026-04-19)

All original epic work landed. Complete summary in [`docs/HANDOFF.md`](docs/HANDOFF.md).

**Shipped:**
- ✅ 9 entities + 1 junction regenerated with current upstream templates
- ✅ EAV paired reads + compound-write use cases via `eav: true`
- ✅ Filtered + paginated search routes; Zod runtime validation; 404 on soft-delete
- ✅ Full CRM Sync Engine v2 (ports, adapter, clients, sync / write / schema use cases, module wiring, feature flag)
- ✅ OAuth flow with AES-256-GCM encrypted tokens, auto-refresh, env-gated dev fallback
- ✅ Swagger UI at `/docs`

**Remaining stubs** (operational, not architectural — see [`docs/post-crm-sync-followups.md`](docs/post-crm-sync-followups.md)):
- `StubSyncSubscriptionStore` → DB-backed cursor persistence
- `StubLoopbackFingerprintStore` → Redis (cross-process)
- `InMemoryOAuthStateStore` → Redis (cross-process CSRF safety)
- `STUB_PROVIDER` hardcode → per-integration dispatch from integrations table
- Session-auth middleware → replaces `userId` query param on `/start`
- `CrmObjectMapping` onboarding UI (ADR-4, custom SFDC object names)

**Product follow-ups:**
- HubSpot adapter (parallel ICrmPort impl)
- `opportunity_stage_history` temporal junction (ADR-11, Jolt Effect analytics)
- UI surfacing of sync runs (status bar, last-sync timestamp)
- Real Salesforce sandbox integration test

---

## Related repos

- [`codegen-patterns`](https://github.com/pattern-stack/codegen-patterns) — template source of truth (`@pattern-stack/codegen`). This project tracks it via a sibling checkout.
- [`agentic-patterns-ts`](https://github.com/pattern-stack/agentic-patterns) — agent framework (planned integration).
- v1 (a previous internal app) — reference implementation. Patterns have evolved significantly; v2 is the canonical shape.
