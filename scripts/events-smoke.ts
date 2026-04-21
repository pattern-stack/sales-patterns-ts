/**
 * Events Phase A smoke — proves TypedEventBus → DrizzleEventBus → domain_events
 * outbox is live end-to-end.
 *
 * Publishes one of each event type we declared (crm_sync_started,
 * crm_entity_persisted, crm_sync_completed, crm_sync_failed) via the DI-wired
 * TypedEventBus, then queries the domain_events table and asserts shape.
 *
 * Does NOT exercise SyncCrmEntitiesUseCase's emit sites — that requires a
 * working sync (SFDC tokens expired, HubSpot adapter uses a separate wiring).
 * This smoke scopes to: "the event bus primitive works in this repo."
 *
 * Usage:  bun scripts/events-smoke.ts
 */
import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { sql } from 'drizzle-orm';
import { AppModule } from '../src/app.module';
import { TYPED_EVENT_BUS, type TypedEventBus } from '../src/shared/subsystems/events';
import { DRIZZLE, type DrizzleClient } from '../src/shared/database/database.module';

async function main() {
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn'],
  });
  let exitCode = 0;
  try {
    const bus = app.get<TypedEventBus>(TYPED_EVENT_BUS);
    const db = app.get<DrizzleClient>(DRIZZLE);

    const integrationId = '00000000-0000-0000-0000-000000000001';
    const userId = '00000000-0000-0000-0000-000000000002';

    console.log('\n[Events smoke] publishing 4 event types via TypedEventBus');

    await bus.publish('crm_sync_started', integrationId, {
      integrationId,
      userId,
      provider: 'smoke-test',
      entityTypes: ['account', 'contact', 'opportunity'] as unknown as Record<string, unknown>,
      cursor: null,
    });
    console.log('  ✓ crm_sync_started');

    await bus.publish('crm_entity_persisted', integrationId, {
      integrationId,
      userId,
      provider: 'smoke-test',
      entityType: 'opportunity',
      internalId: '00000000-0000-0000-0000-000000000003',
      externalId: 'smoke-deal-1',
      operation: 'created',
      runId: null,
    });
    console.log('  ✓ crm_entity_persisted');

    await bus.publish('crm_sync_failed', integrationId, {
      integrationId,
      userId,
      provider: 'smoke-test',
      entityType: null,
      errorMessage: 'Simulated failure for smoke',
      errorCode: 'SmokeError',
      runId: null,
    });
    console.log('  ✓ crm_sync_failed');

    await bus.publish('crm_sync_completed', integrationId, {
      integrationId,
      userId,
      provider: 'smoke-test',
      counts: { account: 0, contact: 0, opportunity: 1, opportunity_contact: 0 } as unknown as Record<string, unknown>,
      cursor: {} as unknown as Record<string, unknown>,
      durationMs: 42,
      runId: null,
    });
    console.log('  ✓ crm_sync_completed');

    console.log('\n[Events smoke] querying domain_events outbox...');
    const rows = await db.execute(sql`
      SELECT id, type, aggregate_id, aggregate_type, status, direction, pool
      FROM domain_events
      WHERE aggregate_id = ${integrationId}
      ORDER BY occurred_at ASC
    `);

    const data = rows.rows as Array<{
      id: string;
      type: string;
      aggregate_id: string;
      aggregate_type: string;
      status: string;
      direction: string | null;
      pool: string | null;
    }>;

    console.log(`  rows returned: ${data.length}`);
    for (const r of data) {
      console.log(
        `  ${r.type.padEnd(24)} aggregate=${r.aggregate_type} direction=${r.direction ?? '—'} pool=${r.pool ?? '—'} status=${r.status}`,
      );
    }

    const expectedTypes = new Set([
      'crm_sync_started',
      'crm_entity_persisted',
      'crm_sync_failed',
      'crm_sync_completed',
    ]);
    const actualTypes = new Set(data.map((r) => r.type));
    const missing = [...expectedTypes].filter((t) => !actualTypes.has(t));
    const everyChangeDir = data.every((r) => r.direction === 'change');
    const everyPending = data.every((r) => r.status === 'pending');

    console.log(`\n  all 4 types present?   ${missing.length === 0 ? '✓' : `✗ missing: ${missing.join(', ')}`}`);
    console.log(`  direction=change?      ${everyChangeDir ? '✓' : '✗'}`);
    console.log(`  status=pending?        ${everyPending ? '✓' : '✗ (drain polling may have fired)'}`);

    if (missing.length > 0) exitCode = 1;

    // Cleanup so the smoke is idempotent
    await db.execute(sql`DELETE FROM domain_events WHERE aggregate_id = ${integrationId}`);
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
