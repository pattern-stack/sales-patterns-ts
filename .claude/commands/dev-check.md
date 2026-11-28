Run a health check across all Sales Patterns services and report status.

<!-- NOTE: This command needs updating once Docker compose and service topology are defined for v2. -->
<!-- The checks below are the target — actual container names, ports, and commands TBD. -->

## Steps

1. Check Docker containers: `docker compose ps --format json`
2. Check API health: `curl -sk http://localhost:3000/api/health`
3. Check database connectivity: `pnpm run db:check` (or equivalent Drizzle command)

Report results as a table:

| Service | Status | Action |
|---------|--------|--------|
| Docker | ... | ... |
| API | ... | ... |
| Database | ... | ... |

If anything is down, suggest the fix command (likely `just up` or `docker compose up -d`).
