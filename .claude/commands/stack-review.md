---
description: Deep review and fix cycle for PR stacks — finds bugs, AI doopies, dead code across all branches, then fixes them in-place with restacking
argument-hint: [stack-name or --all]
---

# /stack-review

Orchestrate a thorough code review and fix cycle across a PR stack. Spawns reviewer agents in parallel to audit every branch, collects all issues, then fixes them branch-by-branch (deepest-first) with automatic restacking.

This solves the #1 pain point of stacked PR development: losing track of which issues were addressed, which got lost in restacks, and which remain open.

You are the **lead coordinator**. You delegate review and fixes to agents. You organize, triage, and track issues. You never write code directly.

## Usage

```
/stack-review views-foundation        # Review one stack
/stack-review --all                    # Review all stacks in dependency order
/stack-review views-filters --fix     # Review + auto-fix without human triage
```

**Arguments**:
- `$1`: Stack name (from `st stack status`) or `--all` for all stacks
- `--fix`: Skip triage gate and fix all issues automatically (optional)

## Architecture

```
YOU (lead coordinator — stays lean)
 ├── Phase 1: REVIEW
 │    ├── reviewer-1 (worktree) → branches 1-N/3
 │    ├── reviewer-2 (worktree) → branches N/3-2N/3
 │    └── reviewer-3 (worktree) → branches 2N/3-N
 │
 ├── Phase 2: TRIAGE (human gate)
 │
 ├── Phase 3: FIX
 │    └── fixer (sequential, deepest branch first)
 │        ├── fix branch K → amend commit → restack
 │        ├── fix branch K+1 → amend commit → restack
 │        └── ...
 │
 └── Phase 4: VALIDATE
      ├── validator-1 (worktree) → branches 1-N/3
      ├── validator-2 (worktree) → branches N/3-2N/3
      └── validator-3 (worktree) → branches 2N/3-N
```

## The Loop

### Phase 1: Discover Stack Structure

1. Run `st stack status` to get branch list and order
2. If `--all`, run `st stack graph --all` to get all stacks and dependencies
3. Build the branch lineage (parent → child chain)
4. Partition branches into batches of 3-5 for parallel review

Present the plan:
```
Found stack "views-filters" with 6 branches:
  4-filter-engine → 5-filter-config → 6-filter-value-control → ...

Will spawn 2 reviewer agents, each covering 3 branches.
```

### Phase 2: Review

**Delegate to**: `general-purpose` agents in worktrees (`isolation: "worktree"`)

Spawn one reviewer agent per batch. Each reviewer receives:
- The branch names and their parent branches
- Instructions to `git diff <parent>..<branch>` for each
- The review checklist (see Review Checklist below)

**Reviewer prompt template**:
```
Review these branches by diffing each against its parent.
For each branch, report:
1. Size (files changed, LOC)
2. Review difficulty (Easy/Medium/Hard)
3. Issues found (file:line, severity, description)
4. Verdict (Clean / Minor / Needs fixes)

Branch lineage:
<parent> → <branch1> → <branch2> → ...

Review checklist:
[include Review Checklist section below]
```

Collect all reviewer reports. Deduplicate issues (same issue flagged by overlapping reviews).

### Phase 3: Triage

**Human Gate** (skip with `--fix` flag)

Present all issues organized by branch in stack order:

```markdown
## Issues Found: 14 across 7 branches

### Branch 2: table-infra (Needs fixes)
| # | Severity | Issue | Location |
|---|----------|-------|----------|
| 1 | BUG | Stale closure in toggleFreeze | useFrozenColumnState.ts:40 |
| 2 | DEAD CODE | pinnedColumn never used | DataTable.types.ts:101 |

### Branch 6: filter-value-control (Needs fixes)
| # | Severity | Issue | Location |
|---|----------|-------|----------|
| 3 | BUG | Stale draft state on clear | FilterValueControl.tsx:243 |
...
```

Ask the human:
- **Fix all?** Proceed with fixing every issue
- **Triage?** Human marks each issue as: fix / skip / defer
- **Abort?** Stop here, issues are documented

### Phase 4: Fix

**Strategy**: Fix issues on their originating branch, deepest-first (closest to `main`), then restack downstream branches.

For each branch with issues (in stack order, deepest first):

1. `git checkout <branch>`
2. Spawn a fixer agent (or fix directly for small changes)
3. Fix all issues flagged for this branch
4. Run `bun run build && cd apps/frontend && bun run check` to verify
5. `git add -A && git commit --amend --no-edit`
6. `st stack restack --cascade` to propagate to downstream branches

**Fixer prompt template**:
```
You are on branch <branch>. Fix these issues:

1. [severity] file:line — description
   Suggested fix: ...

2. [severity] file:line — description
   Suggested fix: ...

Rules:
- Fix ONLY the listed issues, do not refactor surrounding code
- Verify build passes after fixes: bun run build
- Do NOT create new commits — stage changes for amending
```

After fixing all branches, do a single `st stack restack --cascade` from the deepest modified branch.

### Phase 5: Validate

Spawn validator agents in parallel worktrees (same pattern as Phase 2) to run build + lint + tests on every branch.

Report:
```markdown
## Validation Results

| Branch | Build | Lint | Tests | Status |
|--------|-------|------|-------|--------|
| 1-schema | Pass | Pass | Pass | OK |
| 2-table-infra | Pass | Pass | Pass | OK |
...

All 14 branches validated clean.
```

If any branch fails validation, report and ask human whether to retry fix or skip.

### Phase 6: Report

Final summary:
```markdown
## Stack Review Complete

**Reviewed**: 14 branches across 3 stacks
**Issues found**: 23
**Issues fixed**: 19
**Issues skipped**: 3 (deferred)
**Issues remaining**: 1 (validation failure)

### Fixed Issues
[list with branch, issue, resolution]

### Skipped Issues
[list with reason]

### Remaining Issues
[list with suggested next steps]
```

## Review Checklist

Reviewers should check for:

**Bugs (highest priority)**:
- Stale closures (reading state after setState without updater function)
- Missing dependency arrays in useEffect/useCallback/useMemo
- Type assertions hiding real type errors (`as unknown as T`)
- Race conditions in async operations
- Off-by-one errors in array operations
- Unhandled promise rejections (empty catch blocks)

**AI Coding Antipatterns**:
- Dead code (unused imports, exports, functions, variables, props)
- Copy-paste duplication (same logic in multiple files)
- Placeholder TODOs left behind
- Misleading comments (comment says X, code does Y)
- Over-engineered abstractions for simple operations
- Registries/configs that are defined but never consumed
- `console.log` left in production code
- Hardcoded values that should be props/config/tokens

**Architecture**:
- Wrong abstraction level (component doing too much)
- Prop-drilling that should use context
- Missing memoization on expensive computations
- Circular or inconsistent import patterns
- Duplicate sources of truth

**Performance**:
- Expensive computations without useMemo
- Functions recreated every render without useCallback (when passed as props)
- Object/array literals in render path creating new references

**Stack-specific**:
- Changes that belong on a different branch
- Snapshot code copied verbatim when it should be adapted
- Shared files edited beyond this branch's scope

## Human Gates

| After Phase | Gate | Approval Criteria |
|------------|------|-------------------|
| Review | Issue Triage | Which issues to fix, skip, or defer? |
| Fix | Fix Verification | Did the fixes introduce new problems? |
| Validate | Final Sign-off | All branches clean, ready to submit? |

## Error Handling

- **Reviewer agent fails**: Retry once. If still fails, review that batch manually.
- **Fix breaks build**: Revert the fix (`git checkout -- .`), mark issue as "needs manual fix".
- **Restack conflicts**: Stop and present conflicts to human. May need manual resolution.
- **Validation fails after fixes**: Report which branch and what failed. Human decides retry or manual fix.
