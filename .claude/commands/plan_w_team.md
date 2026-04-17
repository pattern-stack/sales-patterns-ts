Create an implementation plan using the specifier+validator agent team pattern.

## Process

1. **Research Phase** (you, the coordinator):
   - Understand the request
   - Read relevant files and understand the codebase context
   - Identify the scope of changes needed

2. **Planning Phase** (you):
   - Draft an implementation spec (see `/plan` format)
   - Write it to `.claude/specs/<date>-<kebab-case-name>.md`

3. **Validation Phase** (`validator` agent):
   - Delegate to the validator agent to review the plan
   - The validator checks for:
     - Completeness (any missing steps?)
     - Correctness (will this actually work?)
     - Conflicts (does it break existing code?)
     - Minimal scope (is anything unnecessary?)
   - Incorporate validator feedback into the spec

4. **Execution Phase** (`implementer` agent):
   - Delegate implementation to the implementer agent with the finalized spec
   - Implementer follows steps, runs quality gates

5. **Review Phase** (`validator` agent):
   - Delegate final review to the validator agent
   - Validator runs `just test` and `pnpm run check`
   - Reports any issues for the implementer to fix

## Progress Reporting

If the input references a GitHub Issue (e.g., `#42`), post progress comments:

```bash
gh issue comment 42 --body "Phase: spec drafted. Summary: ..."
```

Post at: spec drafted, validator feedback, implementation started, validation result.

## Output

After the full cycle, report:
- What was planned
- What was built
- What the validator found
- Final status (PASS/FAIL)
