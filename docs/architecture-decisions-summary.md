# Architecture Decisions — Layer Rules Summary

## The Four Layers

```
Controller → Use Case → Service (Application Service) → Repository
```

Each layer has one job. No skipping. No optional layers.

## Repository (= Pattern Stack Feature Service)

Single-table data access. Extends a family base class that provides inherited CRUD (findById, list, create, update, delete). Concrete classes add entity-specific query methods only. Repositories know about SQL/Drizzle. Nothing else does.

**Rules:**
- One repository per table
- No business logic — pure data access + filtering + sorting
- No cross-repository imports (enforced by lint)
- Family bases provide shared patterns (synced entities get `findByExternalId`, activity entities get `findByDateRange`, etc.)

## Service / Application Service (= Pattern Stack Molecule Entity)

DDD aggregate for a domain. This is where domain expertise lives. A service composes one or more repositories into a coherent domain API with convenience methods, validation, and domain rules.

**Rules:**
- One service per domain aggregate (OpportunityService, TranscriptService, DocumentService)
- May import and READ from any repository in the project, including cross-domain
- May only WRITE to repositories in its own domain
- No side effects — no events, no jobs, no external calls, no LLM invocations
- The service is the place for domain-specific logic: `transcript.isEnrichmentComplete()`, `document.checkOwnership()`, `opportunity.advanceStage()`

**What belongs here (examples for integration domains):**
- `TranscriptIntegrationService.findPendingEnrichment()` — queries transcripts that need processing
- `TranscriptIntegrationService.applyEnrichment(id, analytics)` — writes enrichment data to the transcript
- `TranscriptIntegrationService.classifyEnrichmentStatus(transcript)` — determines if complete/pending/given_up
- `DocumentIntegrationService.checkOwnership(docId, userId)` — validates ownership before sync
- `DocumentIntegrationService.resolveOpportunityLink(doc)` — finds which opportunity a document belongs to

**What does NOT belong here:**
- Calling external APIs (Gong, Google, Notion) — that's a port, invoked from a use case
- Emitting events (`transcript.enriched`) — use case concern
- Enqueuing retry jobs — use case concern
- Any I/O beyond the database

## Use Case (= Pattern Stack Molecule Workflow)

Business workflow that orchestrates services and produces side effects. Named semantically (`SyncTranscripts`, `EnrichPendingTranscripts`, `IngestDocument`), not CRUD-style.

**Rules:**
- Composes multiple services (including cross-domain)
- Is the ONLY layer that may: emit events, enqueue jobs, call external ports, invoke LLM/agents
- Every operation exposed to consumers (REST, tRPC, MCP, agent tools) is a use case
- Read use cases exist for uniform contract — they're one-liners delegating to the service
- Use cases may call other use cases, but only if the called use case is also independently exposed to consumers

**Integration sync example (a single run is always one domain):**
```
SyncIntegrationUseCase.execute(subscriptionId)
  ���── resolves subscription → domain, adapter, integration
  ├── port = registry.getPort(subscription.adapter)         ← hexagonal port
  ├── processor = processorRegistry.get(subscription.domain) ← DI-resolved service
  ├── result = port.sync(credentials, cursor)
  ├── for each item:
  │     itemResult = processor.applyItem(userId, item)       ← domain service
  │     if itemResult.isReadyForProcessing && opportunityId:
  │       createArtifact(...)                                ← side effect
  │       publishEvent(ArtifactCreatedEvent)                 ← side effect
  ├── updateCursor(...)
  └── recordSyncRun(...)
```

The use case knows the recipe. The services know the ingredients. The ports know how to talk to external systems. Each is independently testable.

## Controller (= Pattern Stack Organism Router)

Thin protocol adapter. Translates HTTP/tRPC/MCP into use case calls. Zero business logic. Controllers import use cases only — never services, never repositories.

## Hexagonal Ports (for external systems)

External system access is abstracted behind port interfaces with provider-specific adapters. Use cases call ports, never adapters directly. A provider registry dispatches by key.

```
TranscriptPort (interface)
  ├── GongTranscriptAdapter (implements port)
  ├── GranolaTranscriptAdapter (implements port)
  └── registered in ProviderRegistry, dispatched by provider key
```

**The port contract is domain-agnostic.** `TranscriptPort.fetchEnrichment(externalId)` returns a canonical shape regardless of whether the source is Gong, Granola, or Google Meet. The adapter translates provider-specific responses into the canonical model.

## The Integration Sync Pattern (your specific case)

A single sync run always processes one domain — a subscription syncs transcripts OR documents, never both. The use case is domain-agnostic; domain-specific logic lives in Application Services that implement a shared `ISyncItemProcessor` interface, resolved via DI by `subscription.domain`.

```
SyncIntegrationUseCase (orchestrator — domain-agnostic)
  ├── ISyncItemProcessor (DI-resolved by subscription.domain)
  │     ├── TranscriptIntegrationService (enrichment classification, user resolution, content building)
  │     └── DocumentIntegrationService (ownership, opportunity linking, source mapping)
  ├── Port (DI-resolved by subscription.adapter — fetch from Gong/Google/Notion/etc.)
  ├── CreateArtifactUseCase (artifact creation when item is ready for processing)
  ├── EventBus (side effect — emit ArtifactCreatedEvent, domain events)
  └── JobQueue (side effect — schedule retries)
```

The flow for every domain is identical:
```
port.sync() → processor.applyItem() → SyncItemResult
  → if isReadyForProcessing && opportunityId:
      createArtifact() + publishEvent()    ← use case handles side effects uniformly
```

Each domain's Application Service owns the domain expertise (enrichment lifecycle for transcripts, dedup for documents). The use case only knows about the shared `SyncItemResult` contract. New domains register a processor — the use case never changes.

## Key Principle

The sharp test for where logic lives: **if it can produce a side effect outside the database, it's a use case. Otherwise it's a service method.** No exceptions. No judgment calls.
