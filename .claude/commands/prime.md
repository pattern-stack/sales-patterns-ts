Load project context for this session.

Read and internalize these files:

1. Root `CLAUDE.md` — architecture, families, codegen workflow, key decisions
2. `.claude/sdlc.yml` — stack config
3. `specs/2026-04-16-crm-sync-engine-overhaul.md` — **primary architecture doc** (ADRs 1-12, build stacks, ICrmPort)
4. `specs/2026-04-18-adr-13-14-eav-and-patterns.md` — **ADR-13 (revised): EAV dual-write lives in use cases, not services or repositories** + ADR-14 (app-defined patterns)
5. `specs/2026-04-16-eav-dimension-sets.md` — EAV evolution plan
6. `.claude/primitives/codegen/clean-lite-ps.md` — codegen YAML schema reference
7. `/Users/dug/Projects/codegen-patterns/docs/adrs/ADR-003-service-vs-use-case-boundary.md` — upstream rule for what goes in services vs use cases
8. `/Users/dug/Projects/codegen-patterns/docs/adrs/ADR-004-cross-domain-access-rules.md` — upstream rule for cross-domain reads (allowed) vs writes (use case only)

**Internalize before writing any code:**
- Services may read any repo. Services may call same-domain services. Services MAY NOT write cross-domain — not via another repo, not via another service.
- Cross-domain writes (including EAV dual-write) live in **use cases** composing multiple services inside one `db.transaction`.
- `field_values` is a **separate domain** from `opportunities`/`accounts`/`contacts`. EAV dual-write is a cross-domain write by definition, so it belongs in a use case.

Then run:
- `git log --oneline -20` for recent commits
- `git status` for uncommitted work
- `ls entities/` for defined entity YAMLs

After loading, provide a brief summary:
- Current branch and recent activity
- Any uncommitted changes
- Which entities are defined
- Key architectural notes: CRM sync build stacks, current phase

Keep the summary to 5-10 lines. You are now primed and ready to work.
