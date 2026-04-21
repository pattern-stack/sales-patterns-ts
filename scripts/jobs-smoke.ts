/**
 * Jobs Phase B smoke — proves the IJobOrchestrator substrate is live.
 *
 * Phase B goal: substrate only, no migration of existing flows. Smoke validates:
 *   1. IJobOrchestrator.start() persists a job_run row
 *   2. IJobRunService.listForScope() reads it back via scope query
 *   3. IJobOrchestrator.cancel() transitions status correctly
 *
 * Does NOT exercise the worker claim loop — that would require a
 * JobWorkerModule spin-up. Phase C will migrate SyncCrmEntitiesUseCase
 * to a @JobHandler and run the worker.
 *
 * Usage: bun scripts/jobs-smoke.ts
 */
import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { sql } from 'drizzle-orm';
import { AppModule } from '../src/app.module';
import {
  JOB_ORCHESTRATOR,
  JOB_RUN_SERVICE,
  type IJobOrchestrator,
  type IJobRunService,
} from '../src/shared/subsystems/jobs';
import { DRIZZLE, type DrizzleClient } from '../src/shared/database/database.module';

async function main() {
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn'],
  });
  let exitCode = 0;
  try {
    const orchestrator = app.get<IJobOrchestrator>(JOB_ORCHESTRATOR);
    const runs = app.get<IJobRunService>(JOB_RUN_SERVICE);
    const db = app.get<DrizzleClient>(DRIZZLE);

    const tenantId = '00000000-0000-0000-0000-000000000001';
    const entityId = '00000000-0000-0000-0000-0000000000aa';

    // Register a minimal 'echo' job definition. Production would declare these
    // via @JobHandler decorators registered at module boot; for the smoke we
    // insert directly.
    await db.execute(sql`
      INSERT INTO job (type, version, pool, retry_policy)
      VALUES (
        'echo',
        1,
        'interactive',
        ${JSON.stringify({ attempts: 1, backoff: 'fixed', baseMs: 0 })}::jsonb
      )
      ON CONFLICT (type) DO NOTHING
    `);

    console.log('\n[Jobs smoke] starting a job_run');
    const run = await orchestrator.start(
      'echo',
      { msg: 'hello from smoke' },
      {
        scope: { entityType: 'integration', entityId },
        tenantId,
        triggerSource: 'manual',
      },
    );
    console.log(`  ✓ started run id=${run.id} status=${run.status} type=${run.type}`);

    const scoped = await runs.listForScope('integration', entityId, { tenantId });
    console.log(`  listForScope returned ${scoped.length} run(s)`);
    const found = scoped.find((r) => r.id === run.id);
    if (!found) {
      console.log('  ✗ newly-started run NOT found by scope query');
      exitCode = 1;
    } else {
      console.log(`  ✓ scope lookup matched run (status=${found.status})`);
    }

    console.log('\n[Jobs smoke] cancelling the run');
    await orchestrator.cancel(run.id, { tenantId });
    const rows = await db.execute(
      sql`SELECT id, status, job_type, scope_entity_type, scope_entity_id FROM job_run WHERE id = ${run.id}`,
    );
    const row = (rows.rows as Array<{
      id: string;
      status: string;
      job_type: string;
      scope_entity_type: string | null;
      scope_entity_id: string | null;
    }>)[0];
    if (!row) {
      console.log('  ✗ row vanished after cancel?');
      exitCode = 1;
    } else {
      console.log(
        `  row after cancel: status=${row.status} type=${row.job_type} scope=${row.scope_entity_type}:${row.scope_entity_id}`,
      );
      if (row.status !== 'canceled') {
        console.log(`  ✗ expected status=canceled, got ${row.status}`);
        exitCode = 1;
      } else {
        console.log('  ✓ status transitioned to canceled');
      }
    }

    // Cleanup
    await db.execute(sql`DELETE FROM job_step WHERE job_run_id = ${run.id}`);
    await db.execute(sql`DELETE FROM job_run WHERE id = ${run.id}`);
    await db.execute(sql`DELETE FROM job WHERE type = 'echo'`);
    console.log('\n  cleaned up smoke rows');

    console.log(exitCode === 0 ? '\n[OK]' : '\n[FAILED]');
  } catch (e) {
    console.error('\n[FATAL]', e);
    exitCode = 1;
  } finally {
    await app.close();
  }
  process.exit(exitCode);
}

void main();
