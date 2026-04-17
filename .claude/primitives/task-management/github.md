# GitHub Issues Conventions

## Issue Format
- Title: imperative verb phrase (e.g., "Add person entity module")
- Labels: stack (`backend`, `frontend`, `infra`), type (`feature`, `bug`, `chore`, `spike`)
- Milestone: epic grouping
- Reference: `#NNN` format (e.g., `#42`)

## Branch Naming
- Feature: `{issue-number}/{slug}` (e.g., `42/add-person-entity`)
- No prefix (no `feat/`, `fix/`, etc. — the issue label carries that info)

## Commit Style
- Conventional commits: `feat(scope): description`, `fix(scope): description`, `chore: description`
- Reference issue in commit body, not title
- One commit per logical change

## PR Conventions
- Title matches the primary commit message
- Body: `## Summary` + `## Test plan`
- Link issue: `Closes #NNN`
- Draft PRs for WIP, ready for review when CI passes

## CLI
- Use `gh` CLI for all GitHub operations
- `gh issue list`, `gh issue create`, `gh pr create`, etc.
