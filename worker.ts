/**
 * Standalone job worker entrypoint.
 *
 * Runs in a SEPARATE process from the API server. Rationale:
 * - Isolation: runaway / stuck jobs do NOT block HTTP handlers. We chose
 *   standalone after seeing embedded workers lock up the API on stale jobs.
 * - Independent scaling: workers and API scale on different signals.
 *
 * Standard split-worker topology (two processes):
 *   POOLS=events_inbound,events_change,events_outbound bun worker.ts   # worker-events
 *   POOLS=crm_sync,crm_outbound,interactive,batch bun worker.ts        # worker-user
 *
 * Dev fallback (single process, all pools):
 *   bun worker.ts   # no POOLS env → polls all 7 pools; convenient but not
 *                   # production topology (bridge drain competes with user work)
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
import { BRIDGE_RESERVED_POOLS, BridgeModule } from '@shared/subsystems/bridge';
import { EventsModule } from '@shared/subsystems/events';
import { CryptoModule } from '@shared/crypto/crypto.module';
import { CrmModule } from './src/modules/crm/crm.module';
import { CrmSyncModule } from './src/modules/crm/sync/crm-sync.module';
import { GENERATED_MODULES } from './src/generated/modules';
import { Global, Module as NestModule } from '@nestjs/common';
import { OPENAPI_REGISTRY, OpenApiRegistry } from '@shared/openapi';

/**
 * Worker-side @Global() wrapper around OPENAPI_REGISTRY — mirrors the
 * AppModule shim so generated entity modules (which inject the token at
 * onModuleInit) resolve cleanly inside the worker process.
 */
@Global()
@NestModule({
  providers: [{ provide: OPENAPI_REGISTRY, useValue: new OpenApiRegistry() }],
  exports: [OPENAPI_REGISTRY],
})
class WorkerOpenApiModule {}

const SHUTDOWN_TIMEOUT_MS = 30_000;

// User pools — must stay in sync with codegen.config.yaml:jobs.pools
const USER_POOLS = ['crm_sync', 'crm_outbound', 'interactive', 'batch'];

/**
 * Resolve the pools this worker process should poll.
 *
 * When POOLS is set, use exactly those pools — the caller (patterns.yaml
 * worker-events / worker-user entries, or ops) is responsible for correct
 * partitioning. When POOLS is unset, default to all pools (reserved +
 * user) for the single-process dev fallback.
 *
 * Critically: never implicitly merge BRIDGE_RESERVED_POOLS into an explicit
 * POOLS list. worker-user must NOT poll events_* or it races with
 * worker-events for wrapper claims → double-delivery risk.
 */
function resolvePools(): string[] {
  const raw = process.env.POOLS?.trim();
  if (raw) {
    return raw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  }
  // Dev fallback: single process claims everything.
  return [...BRIDGE_RESERVED_POOLS, ...USER_POOLS];
}

@Module({
  imports: [
    DatabaseModule,
    CryptoModule,
    EventsModule.forRoot({ backend: 'drizzle', multiTenant: true }),
    JobsDomainModule.forRoot({ backend: 'drizzle', multiTenant: true }),
    BridgeModule.forRoot({ backend: 'drizzle', multiTenant: true }),
    WorkerOpenApiModule,
    // User @JobHandler classes must be loaded in-process for their decorator
    // to populate JOB_HANDLER_REGISTRY. For `crm.sync.poll`, that means
    // importing CrmSyncModule — which provides CrmSyncJob (Phase 2a moved
    // it out of CrmModule to break a DI cycle with CrmSyncOrchestrator).
    // CrmModule still has TriggerCrmSyncUseCase and the adapter registries
    // CrmSyncFactory depends on; the generated modules come along so all
    // injected repositories/services resolve.
    ...GENERATED_MODULES,
    CrmModule,
    CrmSyncModule,
    JobWorkerModule.forRoot({
      mode: 'standalone',
      backend: 'drizzle',
      multiTenant: true,
      pools: resolvePools(),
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
