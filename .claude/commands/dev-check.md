Run a health check across all Deal Brain services and report status.

## Steps

1. Check Docker containers: `docker compose ps --format json`
2. Check process-compose services: `process-compose process list`
3. Check API health: `curl -sk https://localhost:3001/api/health`
4. Check Electric health: `curl -s http://localhost:30000/v1/health`
5. Check Redis/Valkey: `docker exec dealbrain-valkey-1 valkey-cli ping`
6. Check DB connectivity: `echo "SELECT 1;" | PGPASSWORD=$(grep DB_PASSWORD .env | cut -d= -f2) psql -h $(grep DB_HOST .env | cut -d= -f2) -p $(grep DB_PORT .env | cut -d= -f2) -U $(grep DB_USERNAME .env | cut -d= -f2) -d $(grep DB_NAME .env | cut -d= -f2)`
7. Check for pending migrations: `npx dotenvx run -- bun --filter '@repo/db' db:check 2>&1 | tail -3`

Report results as a table:

| Service | Status | Action |
|---------|--------|--------|
| Docker | ... | ... |
| API | ... | ... |
| Worker | ... | ... |
| Electric | ... | ... |
| Redis | ... | ... |
| Database | ... | ... |
| Migrations | ... | ... |

If anything is down, suggest the fix command.
