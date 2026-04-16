---
description: Dry-run the CI code review locally before marking PRs ready — catches everything the GitHub Action would flag
argument-hint: [PR number, stack name, or --all]
---

# /pre-review

Run the **exact same review** that the `claude.yml` GitHub Action runs on `ready_for_review` — but locally, before you mark the PR ready. This prevents the flood of new review comments that appear when transitioning from draft to ready.

## Critical rules

1. **You are only the coordinator.** You MUST NOT review code yourself. Spawn subagents for ALL reviews.
2. **Every reviewer runs in a worktree** (`isolation: "worktree"`) so it gets a clean clone with only the committed `.claude/` config — identical to CI.
3. **Reviewers get fresh context** — no conversation history, no memory. They see exactly what the CI action sees.

## How it works

The CI action reviews the full `gh pr diff` with this prompt:

```
REPO: Tempo-Systems/dealbrain
PR NUMBER: {N}

Review this pull request for code quality, potential bugs, security issues,
and adherence to project conventions.

Only comment on issues that need to be addressed (bugs, security concerns,
code quality problems, convention violations). Do NOT leave positive or
complimentary comments about any changes. If there are no issues to flag,
leave no comments at all.
```

This command replicates that exactly, but outputs findings to the terminal instead of posting GitHub comments.

## Usage

```
/pre-review 1144              # Single PR
/pre-review gong-stack         # All PRs in a stack (parallel)
/pre-review --all              # All open draft PRs
```

## Execution

### Step 1: Resolve PRs

- **Single PR number**: use it directly
- **Stack name**: run `st stack status` to get all PR numbers and branch names
- **`--all`**: run `gh pr list --state open --draft --json number,title,headRefName`

### Step 2: Spawn reviewer agents (parallel)

For EACH PR, spawn a subagent with `isolation: "worktree"`:

```
Agent({
  description: "Pre-review PR #XXXX",
  isolation: "worktree",
  prompt: <see template below>,
})
```

For stacks, launch ALL agents in a single message so they run in parallel.

### Reviewer agent prompt template

```
You are simulating the CI code review that runs on GitHub via claude.yml.
Your job is to review exactly like the CI action would — same scope, same
standards, same output format. Do NOT post any GitHub comments. Report
findings back as text only.

## Setup

1. Run: `git checkout <branch-name>`
2. Run: `gh pr diff <pr-number>` to get the full diff against base
3. Run: `gh pr view <pr-number> --json title,body` for PR context

## Review prompt (exact CI prompt)

REPO: Tempo-Systems/dealbrain
PR NUMBER: <pr-number>

Review this pull request for code quality, potential bugs, security issues,
and adherence to project conventions.

Only comment on issues that need to be addressed (bugs, security concerns,
code quality problems, convention violations). Do NOT leave positive or
complimentary comments about any changes. If there are no issues to flag,
leave no comments at all.

## What to flag

- Bugs: logic errors, race conditions, type safety holes, off-by-one errors
- Security: token/secret exposure in logs, injection, unsafe deserialization
- Code quality: dead code, unused imports/exports, misleading names, duplication
- Convention violations: `any` keyword, `biome-ignore`, missing error handling

## What NOT to flag

- Stylistic preferences that Biome handles (formatting, import order)
- Positive observations ("nice pattern!")
- Suggestions for future improvements unrelated to the diff
- Stack-ordering artifacts (forward references between stacked PR branches)

## Output format

If clean:
```
### PR #XXXX — <title>
**Verdict**: Clean
```

If issues found:
```
### PR #XXXX — <title>
**Verdict**: X issues

| # | Severity | Issue | Location |
|---|----------|-------|----------|
| 1 | BUG | description | file:line |
| 2 | SECURITY | description | file:line |
```

Only report the verdict and table. No preamble, no summary, no suggestions.
```

Fill in `<branch-name>`, `<pr-number>`, and `<title>` from Step 1.

### Step 3: Collect and report

Wait for all agents to complete. Present a unified report:

```
## Pre-review: <stack-name or PR#> (<N> PRs)

<paste each agent's output>

---
**Summary**: X of Y PRs clean. Fix N issues before marking ready.
```

If all clean: `All Y PRs clean. Safe to mark ready.`
