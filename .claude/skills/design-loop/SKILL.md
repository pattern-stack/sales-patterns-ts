---
name: design-loop
description: Run a structured design pass on a UI surface — spec → implement → audit (browser-pilot + designer) → fix → validate, one phase at a time with user gates between phases. Use when the user invokes /design-loop on a design spec, runs a design pass on a feature, or kicks off a UI epic with locked decisions.
disable-model-invocation: true
argument-hint: "[spec-path]"
arguments: [spec_path]
allowed-tools: Bash(git *) Bash(gh *) Read Write Edit Glob Grep
---

# Design Loop

Greenfield design loop. Drives a UI epic from spec to merged code, one phase at a time, with structured audit + user gate per phase.

For audit-only workflow on shipped code, see `/design-audit` instead.

## Spec contract (inlined)

The following block is the canonical spec format. Any spec passed to this skill MUST match this contract.

!`cat ${CLAUDE_SKILL_DIR}/../_design-shared/spec-format.md`

## Prerequisites

Before running, verify these are present. If any is missing, stop and tell the user.

- `gh` CLI authenticated (`gh auth status`).
- `gh-attach-image` skill installed (used for posting screenshots to PR comments on private repos).
- `browser-pilot` agent available (Claude Code built-in or local).
- Three design-loop agents in `.claude/agents/`: `design-specifier`, `design-implementer`, `design-auditor`.
- A generic `validator` agent for the validation gate.

Check with: `ls .claude/agents/design-specifier.md .claude/agents/design-implementer.md .claude/agents/design-auditor.md .claude/agents/validator.md`

## Inputs

`$spec_path` — path to a design spec markdown file. Must conform to the spec contract above.

## Choreography

For each phase in `$spec_path`:

### 1. Spec gate

Spawn `design-specifier` agent with the spec path and current phase number. The specifier verifies the spec follows the contract — version field present, locked decisions are actually locked, atom contracts include TS interfaces, AC are falsifiable.

If the specifier returns gaps:
- Surface them to the user.
- Stop. Do not proceed.

If the specifier returns READY, continue.

### 2. Implement

Spawn `design-implementer` agent with the phase contract. The implementer:
- Adds tokens to theme files
- Creates the atoms enumerated in the spec
- Adds entries to the `/_showcase` route
- Commits with phase number in the message
- Returns commit hash + showcase route URL

### 3. Audit

Spawn `design-auditor` agent (`context: fork`, `agent: design-auditor`). Pass:
- The spec path
- The phase number
- The implementer's commit hash
- The showcase route URL
- The list of declared themes

The auditor uses `browser-pilot` to capture screenshots under each declared theme, then grades against:
- Locked decisions (from the spec)
- Atom-level acceptance criteria (from the spec phase)
- Theme-swap falsification (universal AC)
- WCAG AA contrast (universal AC)

Auditor returns:
- `READY` — no findings, proceed to validation.
- `FIXES` — numbered list of findings, each with file:line + screenshot + recommended fix.
- `BLOCKED` — structural issue requiring user input (e.g., locked decision violated and unclear how to resolve).

### 4. Fix round (if findings)

If auditor returned `FIXES`, dispatch `design-implementer` with the findings list. Implementer addresses findings in a single fix commit. Re-run step 3.

Cap at 3 fix rounds per phase. After 3, escalate to user — something is structurally wrong with the spec or the audit criteria.

If auditor returned `BLOCKED`, surface to user and stop.

### 5. Validate

Spawn generic `validator` agent. Quality-gate matrix:
- `tsc --noEmit` exits 0
- Biome lint exits 0, no `biome-ignore` added
- `/_showcase` route returns HTTP 200
- 0 console errors on showcase route under each declared theme
- Working tree clean (no probe scripts left behind)
- Commit hygiene: phase number in commit message, only files declared in phase deliverables touched

Validator returns PASS or FAIL with specific gate names. On FAIL, surface to user and stop.

### 6. User gate

After validation passes, post a phase summary as a comment on the PR (or print if no PR exists yet):
- Files changed (tree)
- Atoms shipped
- Audit findings resolved (count + summary of last round)
- Validator gate matrix
- Screenshot grid (all themes, via `gh-attach-image`)
- Next phase preview (name + atom count)

Then stop. Wait for user to invoke `/design-loop $spec_path` again to proceed to the next phase, or to issue corrections.

## Stopping conditions

The loop stops (does not auto-continue) on:
- Spec gate gaps
- Auditor `BLOCKED` verdict
- Validator FAIL
- 3-round fix-loop exhaustion
- End of phase (always — user gate is mandatory)
- End of last phase (epic complete)

## Reporting

At every stop, surface:
- Where in the choreography you are (phase N, step M)
- What the agent returned
- What the user can do to resume

Never auto-resume across user gates. Never skip the audit. Never accept `READY-WITH-FIXES` from the auditor — only `READY`, `FIXES`, or `BLOCKED`.

## Worked example

For a complete trace of this loop run on a real epic, see `${CLAUDE_SKILL_DIR}/examples/issue-47.md`.
