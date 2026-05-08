---
name: design-audit
description: Audit shipped UI against a design spec — captures screenshots, grades against locked decisions and acceptance criteria, posts findings to a PR. Use when the user invokes /design-audit on a PR or branch, asks for a visual quality check on shipped code, or wants design findings posted as a PR comment.
disable-model-invocation: true
argument-hint: "[pr-or-branch] [spec-path]"
arguments: [target, spec_path]
allowed-tools: Bash(git *) Bash(gh *) Read Glob Grep
---

# Design Audit

Audit-only workflow. Grades a shipped or in-flight UI surface against a design spec and posts findings. No spec authoring, no implementation, no validation gates — just the audit step from `/design-loop`, runnable standalone.

Use this when:
- A UI delta came out of `/develop` (or hand-coded) and you want a design-quality check before merge.
- You want to assess visual debt on already-merged code.
- A teammate's PR needs a design review and you want a structured findings report.

For full epic-driven design work, use `/design-loop` instead.

## Spec contract (inlined)

!`cat ${CLAUDE_SKILL_DIR}/../_design-shared/spec-format.md`

## Prerequisites

- `gh` CLI authenticated.
- `gh-attach-image` skill installed.
- `browser-pilot` agent available.
- `design-auditor` agent in `.claude/agents/`.

Check: `ls .claude/agents/design-auditor.md`

## Inputs

- `$target` — a PR number (e.g., `47`), a branch name, or a commit SHA. The auditor will check out / fetch as needed.
- `$spec_path` — path to a design spec to grade against. Must conform to the spec contract above.

## Choreography

### 1. Resolve target

If `$target` is a PR number: `gh pr checkout $target` in a worktree.
If branch: `git fetch && git checkout $target`.
If SHA: detached checkout.

Capture: PR number (if any), branch name, head SHA.

### 2. Locate showcase route

The spec declares a `/_showcase` route. Verify it exists in the target's frontend build. If not, the audit cannot proceed in standard mode — fall back to feature-page audit and note this in the report.

### 3. Audit

Spawn `design-auditor` (`context: fork`, `agent: design-auditor`). Pass:
- Spec path
- Head SHA
- Showcase route URL (or feature-page list as fallback)
- Declared themes from the spec

The auditor uses `browser-pilot` to capture screenshots under each theme, grades against locked decisions + acceptance criteria + theme-swap falsification + WCAG AA contrast, and returns a findings report.

Findings categories:
- **Definitely broken** (with file:line + screenshot + fix)
- **Visual polish** (subjective, recommend fix order)
- **Out of scope** (things noticed but not graded — for transparency)

### 4. Post

If `$target` is a PR: post the findings report as a PR comment using `gh-attach-image` for screenshots. Title: `## Design audit — {head_sha}`.

If `$target` is a branch or SHA without a PR: print the report to the user. Offer to file an issue with the findings if useful.

### 5. Stop

This is audit-only. Do not dispatch fixes. Do not run validation gates. Findings are advisory; the user (or a follow-up `/design-loop` run) decides what to act on.

## Reporting format

```markdown
## Design audit — {sha}

**Spec:** {spec_path}
**Themes audited:** {theme1}, {theme2}, ...
**Date:** {date}

### Both-themes overview
{side-by-side screenshot table}

### Definitely broken (N)
1. {finding} — `{file}:{line}` — {screenshot} — fix: {recommendation}
...

### Visual polish (N)
{same format}

### Out of scope (noticed but not graded)
- {thing}

### Recommended fix order
1. ...
```

## Constraints

- Do NOT modify code. This is read-only.
- Do NOT grade against criteria not in the spec. Out-of-scope observations go in their own block, clearly labeled.
- Do NOT post findings without screenshots — every "definitely broken" item requires visual evidence.
- Do NOT skip themes. If the spec declares 3 themes, audit all 3.
