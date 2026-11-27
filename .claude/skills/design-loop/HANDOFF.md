# Handoff — design-loop skill package

This branch ships the v1 of the `/design-loop` and `/design-audit` skills, plus three specialized agents. **Structurally validated, not end-to-end exercised.** Read this before merging or before resuming in a new session.

## What's shipped

```
.claude/
├── skills/
│   ├── _design-shared/
│   │   └── spec-format.md            # canonical spec contract, v1
│   ├── design-loop/
│   │   ├── SKILL.md                  # greenfield orchestrator (user-invocable)
│   │   ├── examples/
│   │   │   └── issue-47.md           # worked trace
│   │   └── HANDOFF.md                # this file
│   └── design-audit/
│       └── SKILL.md                  # audit-only orchestrator
└── agents/
    ├── design-specifier.md           # spec-contract verifier
    ├── design-implementer.md         # phase-and-fix implementer
    └── design-auditor.md             # browser-pilot-driven grader
```

Both SKILL.md files inline `_design-shared/spec-format.md` via shell injection (`!`cat ${CLAUDE_SKILL_DIR}/../_design-shared/spec-format.md``) — single source, no duplication, no symlinks.

## What's been validated

- All 5 frontmatter blocks parse as valid YAML.
- `${CLAUDE_SKILL_DIR}` relative path resolves correctly from both skills to `_design-shared/spec-format.md`.
- All agents referenced by SKILL.md files exist on disk (design-specifier, design-implementer, design-auditor, validator, browser-pilot).
- Shell-injection cat command produces ~100 lines of inlined contract when invoked.

## What has NOT been validated

- **End-to-end loop run.** Needs a real spec, running frontend, PR target. Not exercisable from a packaging session.
- **Claude Code actually inlines the shell-injection at invocation.** Logic is correct per docs, but unverified at runtime in this repo.
- **Agent return-format compliance.** Agent prompts specify `READY` / `FIXES` / `BLOCKED` envelopes; whether real LLM responses honor that strictly is empirical.
- **`disable-model-invocation: true` behavior.** Confirmed in docs but not test-driven here.
- **Cross-repo portability.** Designed to be portable, not yet copied into another repo to verify.

## Smoke test before first real use

1. In Claude Code, type `/` and verify `/design-loop` and `/design-audit` appear in the menu (proves discovery).
2. Type `/design-loop` (no args) — expect a usage message asking for `[spec-path]` (proves arg handling + render).
3. Confirm the `spec-format.md` content appears inlined in the prompt rendered to Claude (look for "Design-loop spec contract — v1" in the response; proves shell injection).
4. Run `/design-loop` against a fixture spec at `examples/smoke/spec.md` — fixture not built yet, deferred (see below).

## Acceptance criteria deferred to follow-up

From the v1 design conversation, four criteria were named for "perfect package." Status:

| Criterion | Status |
|---|---|
| Self-test fixture (`examples/smoke/`) | NOT SHIPPED — deferred. Add a tiny fixture spec + fixture frontend so the package can be smoke-tested in a clean repo. |
| Versioned spec format | SHIPPED — `spec_format: 1` declared, version-mismatch refusal documented in `_design-shared/spec-format.md`. |
| Explicit prerequisites section | SHIPPED — both SKILL.md files have a `## Prerequisites` block with `ls`-based check. |
| Dry-run mode (`--dry-run`) | NOT SHIPPED — deferred. Useful for spec iteration; not blocking for v1. |

## Known open questions

1. **`browser-pilot` is an Anthropic-managed agent**, not local to this repo. Listing it as a prereq is fine for sales-patterns; cross-repo portability assumes other consumers have it. If they don't, the auditor's screenshot capture step needs a fallback.
2. **`gh-attach-image`** is local to this repo (`.claude/skills/gh-attach-image/`). For external distribution, either inline its capability or list it as a hard prereq with install instructions.
3. **The auditor's `<7 finding ceiling`** is a heuristic. Tune after first real use — may need to be theme-count-aware (more themes → more findings expected).
4. **Phase-jumping detection** in the specifier is intent-stated, not algorithmically specified. Specifier may produce false positives. Refine after first use.
5. **The existing `designer.md` agent** in `.claude/agents/` (used by `/develop`) is left untouched. New agents use `design-*` prefix to avoid collision. Consider whether `designer.md` should be deprecated in favor of `design-auditor.md` or kept as a separate role.

## How to resume

If picking up in a new session to ship the deferred items:

1. **Smoke fixture** — create `.claude/skills/design-loop/examples/smoke/spec.md` (3 atoms, 1 theme, 1 phase) + a fixture React surface that satisfies it. Run `/design-loop` against it in a clean checkout to prove the loop completes one phase end-to-end.
2. **Dry-run mode** — add an `arguments: [spec_path, mode]` second arg with default `live`, branch in SKILL.md choreography on `mode == "dry-run"` to print phase plan without spawning agents.
3. **First real run** — pick a small UI surface in sales-patterns' frontend, write a v1 spec for it, run `/design-loop`. Capture failure modes; tune agent prompts.

If picking up to actually use the loop on a real epic:

1. Author a spec following `_design-shared/spec-format.md`.
2. Verify prereqs: `ls .claude/agents/design-{specifier,implementer,auditor}.md .claude/agents/validator.md .claude/agents/browser-pilot.md` — all should exist (browser-pilot is an Anthropic-managed agent in Claude Code).
3. Invoke `/design-loop path/to/spec.md`.
4. The first phase will exercise everything. Watch for: spec gate refusing the spec, auditor returning malformed findings, implementer touching files outside scope. Tune prompts if any of these surface.

## Reference

- Original design conversation: this branch's parent session, anchored on issue pattern-stack/sales-patterns-ts#47.
- Worked trace: `.claude/skills/design-loop/examples/issue-47.md`.
- Skill format docs: https://code.claude.com/docs/en/skills.
