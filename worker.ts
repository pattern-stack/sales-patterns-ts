/**
 * Standalone job worker entrypoint.
 *
 * Runs in a SEPARATE process from the API server. Rationale:
 * - Isolation: runaway / stuck jobs do NOT block HTTP handlers. We chose
 *   standalone after seeing embedded workers lock up the API on stale jobs.
 * - Independent scaling: workers and API scale on different signals.
 * - Per-pool dedication possible (start multiple worker processes with
 *   different POOLS env vars to dedicate a pool to its own process).
 *
 * Invocation:
 *   bun worker.ts                                         # claims all non-reserved pools
 *   POOLS=crm_sync,events_outbound bun worker.ts          # restricted to listed pools
 *
 * Matches AppModule's jobs config — same backend, same multi-tenancy.
 * If you change either here, change the other.
 *
 * SIGTERM triggers graceful shutdown bounded by SHUTDOWN_TIMEOUT_MS; after the
 * timeout the process exits hard so orchestrators (systemd, Kubernetes) can
 * reclaim the slot.
 */
import 'reflect-metadata';
import { Logger, Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';

import { DatabaseModule } from '@shared/database/database.module';
import { JobsDomainModule } from '@shared/subsystems/jobs/jobs-domain.module';
import { JobWorkerModule } from '@shared/subsystems/jobs/job-worker.module';
import { BRIDGE_RESERVED_POOLS } from '@shared/subsystems/bridge';

const SHUTDOWN_TIMEOUT_MS = 30_000;

/**
 * Optional pool allowlist — set POOLS="a,b,c" to restrict this worker
 * process to specific pools. Useful for dedicating a beefy instance to
 * crm_sync while a smaller instance handles events_change etc. Undefined
 * means "claim every non-reserved pool"; JobWorkerModule also always
 * attaches workers to reserved events_* pools so outbox drain works.
 */
function parsePools(): string[] | undefined {
  const raw = process.env.POOLS?.trim();
  if (!raw) return undefined;
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

@Module({
  imports: [
    DatabaseModule,
    JobsDomainModule.forRoot({ backend: 'drizzle', multiTenant: true }),
    JobWorkerModule.forRoot({
      mode: 'standalone',
      backend: 'drizzle',
      multiTenant: true,
      pools: [...BRIDGE_RESERVED_POOLS, ...(parsePools() ?? [])],
      shutdownTimeoutMs: SHUTDOWN_TIMEOUT_MS,
    }),
  ],
})
class WorkerAppModule {}

async function bootstrap(): Promise<void> {
  const logger = new Logger('JobWorker');
  const app = await NestFactory.createApplicationContext(WorkerAppModule, {
    bufferLogs: false,
  });

  let shuttingDown = false;
  const shutdown = async (signal: string): Promise<void> => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.log(`${signal} received — shutting down (timeout ${SHUTDOWN_TIMEOUT_MS}ms)`);

    const forceExit = setTimeout(() => {
      logger.error(`shutdown exceeded ${SHUTDOWN_TIMEOUT_MS}ms — forcing exit`);
      process.exit(1);
    }, SHUTDOWN_TIMEOUT_MS);
    forceExit.unref();

    try {
      await app.close();
      logger.log('shutdown complete');
      process.exit(0);
    } catch (err) {
      logger.error('error during shutdown', err as Error);
      process.exit(1);
    }
  };

  process.on('SIGTERM', () => {
    void shutdown('SIGTERM');
  });
  process.on('SIGINT', () => {
    void shutdown('SIGINT');
  });

  logger.log('job worker started (standalone mode)');
}

bootstrap().catch((err) => {
  // eslint-disable-next-line no-console
  console.error('failed to bootstrap job worker', err);
  process.exit(1);
});
