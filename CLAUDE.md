# CLAUDE.md

Dealbrain v2 — greenfield rebuild using codegen-patterns (Clean-Lite-PS architecture).

## Architecture

DDD + Hexagonal. Four strict layers with enforced unidirectional dependencies:

```
Controller → Use Case → Service → Repository → Database
                                        ↓
External Systems ← Adapters ← Ports ← Use Cases
```

**Layer rules:**
- **Repository** — data access for a single table. Extends a family base class. No business logic.
- **Service** — DDD aggregate for a domain. Composes repositories. Domain logic and convenience methods. May read any repo cross-domain, may only write to own domain.
- **Use Case** — business workflow with side effects. Composes services. Emits events, enqueues jobs, calls external ports, invokes LLM/agents.
- **Controller** — thin REST adapter (NestJS `@Controller`). Calls use cases only. tRPC and MCP are planned extensions.

**Entity families** (each has a repository + service base class with inherited CRUD):
- **core** — the four pillars: Person, Organization, Opportunity, Engagement
- **knowledge** — AI pipeline outputs: Artifact, Fact, FactEntity, content chunks
- **configuration** — tenant config: DealState, DealStateTransition, SavedView
- **infrastructure** — plumbing: Integration, SyncJob, SyncRun, SyncSubscription
- **system** — auth/identity: Tenant, User

**Subsystems (from codegen):** events, jobs, cache, storage, analytics. All follow Protocol → Backend → Factory.
**Planned extensions (dealbrain-specific):** broadcast, integrations, llm, agents. Will follow the same pattern.

## Project Structure

```
apps/backend/src/
  modules/
    <domain>/                     # One folder per domain aggregate
      <domain>.entity.ts          # Drizzle table + TS type
      <domain>.repository.ts      # Extends family base
      <domain>.service.ts         # DDD aggregate
      <domain>.controller.ts      # REST adapter
      <domain>.module.ts          # NestJS wiring
      dto/                        # Zod schemas
      use-cases/                  # Business workflows
        index.ts                  # Barrel — the API surface
    subsystems/                   # Infrastructure (Protocol → Backend → Factory)
  shared/
    base-classes/                 # Family base repos + services
```

## Commands

<!-- These commands are the target workflow. justfile does not exist yet. -->
```bash
just up              # Start Docker + dev server
just down            # Stop Docker
just test            # Run tests
just gen <entity>    # Generate a domain module from YAML
just gen-all         # Generate all domain modules
```

## Code Style

- **Formatter/Linter:** Biome (indent: 2 spaces, quotes: double)
- **TypeScript:** Strict mode, no `any`, no biome-ignore
- **Validation:** Zod everywhere (DTOs, event bodies, tool inputs)
- **Tests:** Vitest, integration-first (real DB via TestContainers, mock only external ports)

## Related Repos

- **codegen-patterns** — `/Users/dug/Projects/sandbox/codegen-patterns` — template source of truth (`@pattern-stack/codegen`)
- **agentic-patterns-ts** — `/Users/dug/Projects/sandbox/agentic-patterns-ts` — agent framework (`@agentic-patterns/core`, `@agentic-patterns/runtime`, `@agentic-patterns/server`)
- **dealbrain v1** — `/Users/dug/Projects/dealbrain` — reference implementation (v1 patterns, not to be copied verbatim)

## Data Model

The v2 canonical data model is documented in `docs/codegen-evolution-data-model/`. It defines four pillars:
- **Person** — a human being in the sales ecosystem (replaces v1 "Contact")
- **Organization** — an entity that can purchase something (replaces v1 "Account")
- **Opportunity** — a finite sales motion with a beginning and end
- **Engagement** — an interaction signal (replaces v1's separate Meeting/Email/Transcript/Activity tables)

**v1 → v2 naming**: Contact → Person, Account → Organization, v1 Organization (WorkOS tenant) → Tenant.
Sync capability is a dimension (external_ids), not a family trait — any entity can sync with external CRMs.
See `docs/dealbrain-domain-model.md` for v1 reference (not to be copied verbatim).

## Key Decisions

- No facade layer — barrel exports in `use-cases/index.ts` provide discoverability
- Every operation (read + write) goes through a use case — uniform contract
- Read use cases are generated one-liners — codegen handles the boilerplate
- Cross-domain writes MUST go through use cases composing multiple services
- Services may read any repo, write only their own domain
- Hexagonal ports for ALL external systems (CRM, LLM, storage, etc.)
- Canonical CRM schemas define the sales-expert field model, providers are adapters
