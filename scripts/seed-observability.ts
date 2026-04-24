/**
 * Seed deterministic observability data for the Jobs & Events viewer gates.
 *
 * Inserts (idempotent via upsert on known ids):
 *   - 2 `job_run` rows sharing `root_run_id = SEEDED_ROOT_RUN_ID` (one
 *     completed, one running).
 *   - 3 `domain_events` rows whose `metadata.rootRunId = SEEDED_ROOT_RUN_ID`.
 *   - 57 additional unrelated events across assorted pools/directions
 *     to fill the default `/events` view with ≥ 60 rows.
 *
 * Flags:
 *   --touch   Insert ONE additional event with `occurredAt = now`, no pool,
 *             no direction. Used by the polling-probe validator step.
 *             This event is always visible on the default `/events` view
 *             (last-1h, no filters).
 *
 * Usage:
 *   bun scripts/seed-observability.ts
 *   bun scripts/seed-observability.ts --touch
 *
 * Exports `SEEDED_ROOT_RUN_ID` + `SEEDED_JOB_RUN_IDS` so A3 tests can
 * reference the same UUIDs the seed writes.
 */
import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { NestFactory } from '@nestjs/core';
import { sql } from 'drizzle-orm';
import { AppModule } from '../src/app.module';
import { DRIZZLE, type DrizzleClient } from '../src/shared/database/database.module';

export const SEEDED_ROOT_RUN_ID = '7f8e9d2a-1111-2222-3333-444455556666';
export const SEEDED_JOB_RUN_IDS = [
  '7f8e9d2a-1111-2222-3333-444455556666', // root job (id === rootRunId)
  '11112222-3333-4444-5555-666677778888', // child run
] as const;

const POOLS = [
  'events_inbound',
  'events_change',
  'events_outbound',
  'interactive',
  'batch',
  'onboarding',
  'billing',
] as const;
const DIRECTIONS = ['inbound', 'change', 'outbound'] as const;
const EVENT_TYPES = [
  'crm.opportunity.updated',
  'crm.account.created',
  'invoice.paid',
  'invoice.failed',
  'user.signup',
  'billing.charge.succeeded',
  'stripe.webhook.received',
];

function isoAgo(minutesAgo: number): string {
  return new Date(Date.now() - minutesAgo * 60_000).toISOString();
}

function deterministicUuid(seed: number): string {
  // Format a UUIDv4-shaped literal with a seed-driven suffix so repeat
  // runs produce the same ids. NOT cryptographically sound — used only
  // for idempotent upsert keys.
  const hex = seed.toString(16).padStart(12, '0');
  return `aaaaaaaa-bbbb-cccc-dddd-${hex}`;
}

async function main() {
  const touch = process.argv.includes('--touch');

  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn'],
  });

  try {
    const db = app.get<DrizzleClient>(DRIZZLE);

    if (touch) {
      const id = randomUUID();
      await db.execute(sql`
        INSERT INTO domain_events (
          id, type, aggregate_id, aggregate_type,
          payload, metadata, occurred_at, status, pool, direction
        ) VALUES (
          ${id}, 'observability.touch', 'touch-probe', 'system',
          ${sql`'{}'::jsonb`}, ${sql`'{}'::jsonb`}, now(), 'processed', NULL, NULL
        )
        ON CONFLICT (id) DO NOTHING
      `);
      console.log(`[touch] inserted event ${id}`);
      return;
    }

    console.log('[seed] inserting correlated job_runs');
    // Upsert two job_runs both carrying root_run_id = SEEDED_ROOT_RUN_ID.
    // The first is its own root (id === root_run_id); the second is a
    // child that inherits root_run_id from the first.
    const rootId = SEEDED_JOB_RUN_IDS[0];
    const childId = SEEDED_JOB_RUN_IDS[1];
    await db.execute(sql`
      INSERT INTO job_runs (
        id, job_type, job_version, parent_run_id, root_run_id,
        scope_entity_type, scope_entity_id, tenant_id,
        tags, pool, priority, status,
        input, trigger_source, trigger_ref,
        run_at, started_at, finished_at, attempts, created_at, updated_at
      ) VALUES
      (
        ${rootId}, 'observability.demo.root', 1, NULL, ${rootId},
        NULL, NULL, NULL,
        ${sql`'{}'::jsonb`}, 'interactive', 0, 'completed',
        ${sql`'{}'::jsonb`}, 'manual', 'seed-observability',
        ${sql`now() - interval '30 minutes'`},
        ${sql`now() - interval '30 minutes'`},
        ${sql`now() - interval '29 minutes'`},
        1, ${sql`now() - interval '30 minutes'`}, now()
      ),
      (
        ${childId}, 'observability.demo.child', 1, ${rootId}, ${rootId},
        NULL, NULL, NULL,
        ${sql`'{}'::jsonb`}, 'batch', 0, 'running',
        ${sql`'{}'::jsonb`}, 'parent', ${rootId},
        ${sql`now() - interval '15 minutes'`},
        ${sql`now() - interval '15 minutes'`},
        NULL, 1, ${sql`now() - interval '15 minutes'`}, now()
      )
      ON CONFLICT (id) DO NOTHING
    `);

    console.log('[seed] inserting 3 correlated domain_events');
    const correlated = [
      {
        id: 'cccccccc-0001-0000-0000-000000000001',
        type: 'observability.demo.started',
        pool: 'interactive',
        direction: 'change',
        minutesAgo: 30,
      },
      {
        id: 'cccccccc-0002-0000-0000-000000000002',
        type: 'observability.demo.progress',
        pool: 'batch',
        direction: 'change',
        minutesAgo: 20,
      },
      {
        id: 'cccccccc-0003-0000-0000-000000000003',
        type: 'observability.demo.completed',
        pool: 'interactive',
        direction: 'change',
        minutesAgo: 5,
      },
    ];
    for (const e of correlated) {
      await db.execute(sql`
        INSERT INTO domain_events (
          id, type, aggregate_id, aggregate_type,
          payload, metadata, occurred_at, status, pool, direction
        ) VALUES (
          ${e.id}, ${e.type}, 'demo-root', 'observability',
          ${sql`'{}'::jsonb`},
          ${sql`jsonb_build_object('rootRunId', ${SEEDED_ROOT_RUN_ID}::text, 'source', 'emitted')`},
          ${sql`${isoAgo(e.minutesAgo)}::timestamptz`},
          'processed', ${e.pool}, ${e.direction}
        )
        ON CONFLICT (id) DO NOTHING
      `);
    }

    console.log('[seed] inserting 57 unrelated events');
    // Fixture volume — spread across 50 minutes so they all land inside
    // the default last-1h window.
    const filler = Array.from({ length: 57 }, (_, i) => ({
      id: deterministicUuid(i + 1),
      type: EVENT_TYPES[i % EVENT_TYPES.length],
      pool: POOLS[i % POOLS.length],
      direction: DIRECTIONS[i % DIRECTIONS.length],
      minutesAgo: (i % 50) + 2,
    }));
    for (const e of filler) {
      await db.execute(sql`
        INSERT INTO domain_events (
          id, type, aggregate_id, aggregate_type,
          payload, metadata, occurred_at, status, pool, direction
        ) VALUES (
          ${e.id}, ${e.type}, 'filler', 'observability',
          ${sql`'{}'::jsonb`}, ${sql`'{}'::jsonb`},
          ${sql`${isoAgo(e.minutesAgo)}::timestamptz`},
          'processed', ${e.pool}, ${e.direction}
        )
        ON CONFLICT (id) DO NOTHING
      `);
    }

    console.log(`[seed] done. SEEDED_ROOT_RUN_ID=${SEEDED_ROOT_RUN_ID}`);
  } finally {
    await app.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
