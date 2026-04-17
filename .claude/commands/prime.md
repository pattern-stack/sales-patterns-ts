Load project context for this session.

Read and internalize these files:

1. Root `CLAUDE.md` — architecture, families, codegen workflow, key decisions
2. `.claude/sdlc.yml` — stack config
3. `specs/2026-04-16-crm-sync-engine-overhaul.md` — **primary architecture doc** (ADRs, build stacks, ICrmPort)
4. `specs/2026-04-16-eav-dimension-sets.md` — EAV evolution plan
5. `.claude/primitives/codegen/clean-lite-ps.md` — codegen YAML schema reference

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
