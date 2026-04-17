# Quality Profile: Strict

All gates must pass before a branch is considered ready for review.

## Gates (in order)

| # | Gate | Command | Pass Criteria |
|---|------|---------|---------------|
| 1 | TypeScript | `pnpm run typecheck` | Zero type errors |
| 2 | Lint | `pnpm run lint` | Zero lint errors |
| 3 | Format | `pnpm run format:check` | All files formatted |
| 4 | Unit Tests | `just test` | All tests pass |
| 5 | Integration Tests | `just test` (included) | All tests pass, real DB via TestContainers |
| 6 | Build | `pnpm run build` | Build succeeds |

## Shortcut
```bash
just test && pnpm run check    # Runs all essential gates
```

## Coverage Guidelines
- New code: aim for 80%+
- Critical paths (use cases, domain logic): aim for 90%+
- Repository CRUD: covered by integration tests against real DB

## What NOT to Skip
- TypeScript strict mode errors — fix them, don't cast to `any`
- Biome lint errors — fix them, don't add `biome-ignore`
- Failing tests — investigate root cause, don't skip or disable
