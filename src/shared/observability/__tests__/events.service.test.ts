/**
 * Events service integration tests.
 *
 * Env-gated — skips unless `OBSERVABILITY_E2E_DATABASE_URL` (or
 * `CRM_E2E_DATABASE_URL` as a fallback) points at a Postgres with the v2
 * schema applied. Mirrors the `sync-crm-entities.e2e.test.ts` pattern:
 * direct drizzle connect, no NestJS DI.
 *
 * Tests:
 *   1. Empty range → items: [], nextCursor: null.
 *   2. poolId filter scopes rows; unknown poolId returns empty list.
 *   3. rootRunId filter matches `metadata->>'rootRunId'`.
 *   4. since cutoff excludes older rows.
 *   5. limit + cursor keyset pagination (5 events across known timestamps).
 *   6. direction filter.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'bun:test';
import { drizzle } from 'drizzle-orm/node-postgres';
import { sql } from 'drizzle-orm';
import { Pool } from 'pg';
import { randomUUID } from 'node:crypto';
import { ObservabilityEventsService } from '../events.service';

const DATABASE_URL =
  process.env.OBSERVABILITY_E2E_DATABASE_URL ??
  process.env.CRM_E2E_DATABASE_URL;

const describeE2E = DATABASE_URL ? describe : describe.skip;

describeE2E('ObservabilityEventsService (integration)', () => {
  let pool: Pool;
  let db: ReturnType<typeof drizzle>;
  let service: ObservabilityEventsService;
  let testPrefix: string;

  beforeAll(() => {
    pool = new Pool({ connectionString: DATABASE_URL });
    db = drizzle(pool);
    service = new ObservabilityEventsService(db as never);
  });

  beforeEach(() => {
    // Each test uses a unique aggregate_id prefix so tests don't pollute
    // each other and don't need a full table wipe.
    testPrefix = `test-${randomUUID()}`;
  });

  afterEach(async () => {
    await db.execute(
      sql`DELETE FROM domain_events WHERE aggregate_id LIKE ${testPrefix + '%'}`,
    );
  });

  async function insertEvent(params: {
    occurredAtMsAgo: number;
    pool?: string | null;
    direction?: 'inbound' | 'change' | 'outbound' | null;
    metadata?: Record<string, unknown>;
  }): Promise<string> {
    const id = randomUUID();
    const occurredAt = new Date(Date.now() - params.occurredAtMsAgo);
    const metadata = params.metadata ?? {};
    await db.execute(sql`
      INSERT INTO domain_events (
        id, type, aggregate_id, aggregate_type,
        payload, metadata, occurred_at, status, pool, direction
      ) VALUES (
        ${id}, 'test.event', ${testPrefix + '-' + id}, 'test',
        ${sql`'{}'::jsonb`},
        ${sql.raw(`'${JSON.stringify(metadata).replace(/'/g, "''")}'::jsonb`)},
        ${sql`${occurredAt.toISOString()}::timestamptz`},
        'processed', ${params.pool ?? null}, ${params.direction ?? null}
      )
    `);
    return id;
  }

  it('returns empty list when no events in range', async () => {
    const result = await service.list({ since: new Date().toISOString(), limit: 100 });
    expect(result.items.filter((i) => i.aggregateId.startsWith(testPrefix))).toEqual([]);
    expect(result.nextCursor).toBeNull();
  });

  it('filters by poolId and returns empty for unknown pool', async () => {
    await insertEvent({ occurredAtMsAgo: 5_000, pool: 'interactive' });
    await insertEvent({ occurredAtMsAgo: 6_000, pool: 'interactive' });
    await insertEvent({ occurredAtMsAgo: 7_000, pool: 'batch' });

    const matching = await service.list({ poolId: 'interactive', limit: 100 });
    const ours = matching.items.filter((i) => i.aggregateId.startsWith(testPrefix));
    expect(ours.length).toBe(2);
    expect(ours.every((e) => e.pool === 'interactive')).toBe(true);

    const unknown = await service.list({ poolId: 'nonexistent_pool_xyz', limit: 100 });
    expect(
      unknown.items.filter((i) => i.aggregateId.startsWith(testPrefix)).length,
    ).toBe(0);
  });

  it('filters by rootRunId via metadata jsonb path', async () => {
    const rootRunId = randomUUID();
    await insertEvent({ occurredAtMsAgo: 5_000, metadata: { rootRunId } });
    await insertEvent({ occurredAtMsAgo: 6_000, metadata: { rootRunId: randomUUID() } });
    await insertEvent({ occurredAtMsAgo: 7_000, metadata: {} });

    const result = await service.list({ rootRunId, limit: 100 });
    const ours = result.items.filter((i) => i.aggregateId.startsWith(testPrefix));
    expect(ours.length).toBe(1);
    expect(ours[0]?.rootRunId).toBe(rootRunId);
  });

  it('excludes rows older than `since`', async () => {
    await insertEvent({ occurredAtMsAgo: 10 * 60_000 }); // 10 min ago
    await insertEvent({ occurredAtMsAgo: 2 * 60_000 }); // 2 min ago

    const since = new Date(Date.now() - 5 * 60_000).toISOString();
    const result = await service.list({ since, limit: 100 });
    const ours = result.items.filter((i) => i.aggregateId.startsWith(testPrefix));
    expect(ours.length).toBe(1);
  });

  it('keyset-paginates on occurredAt desc via cursor', async () => {
    // Insert 5 events at known staggered timestamps.
    const ids = await Promise.all([
      insertEvent({ occurredAtMsAgo: 10_000 }),
      insertEvent({ occurredAtMsAgo: 20_000 }),
      insertEvent({ occurredAtMsAgo: 30_000 }),
      insertEvent({ occurredAtMsAgo: 40_000 }),
      insertEvent({ occurredAtMsAgo: 50_000 }),
    ]);

    // Filter down to just ours via a tight `since`.
    const since = new Date(Date.now() - 60_000).toISOString();
    const page1 = await service.list({ since, limit: 2 });
    const p1ours = page1.items.filter((i) => i.aggregateId.startsWith(testPrefix));
    expect(p1ours.length).toBe(2);
    // Newest first.
    expect(p1ours[0]?.id).toBe(ids[0]);
    expect(p1ours[1]?.id).toBe(ids[1]);
    expect(page1.nextCursor).not.toBeNull();

    const page2 = await service.list({
      since,
      limit: 2,
      cursor: page1.nextCursor!,
    });
    const p2ours = page2.items.filter((i) => i.aggregateId.startsWith(testPrefix));
    expect(p2ours.length).toBe(2);
    expect(p2ours[0]?.id).toBe(ids[2]);
    expect(p2ours[1]?.id).toBe(ids[3]);
  });

  it('filters by direction', async () => {
    await insertEvent({ occurredAtMsAgo: 5_000, direction: 'inbound' });
    await insertEvent({ occurredAtMsAgo: 6_000, direction: 'outbound' });
    await insertEvent({ occurredAtMsAgo: 7_000, direction: 'change' });

    const inbound = await service.list({ direction: 'inbound', limit: 100 });
    const ours = inbound.items.filter((i) => i.aggregateId.startsWith(testPrefix));
    expect(ours.length).toBe(1);
    expect(ours[0]?.direction).toBe('inbound');
  });

  it('derives source from direction when metadata.source is absent', async () => {
    await insertEvent({ occurredAtMsAgo: 5_000, direction: 'inbound' });
    await insertEvent({ occurredAtMsAgo: 6_000, direction: 'outbound' });
    await insertEvent({ occurredAtMsAgo: 7_000, direction: 'change' });
    await insertEvent({ occurredAtMsAgo: 8_000, direction: null });

    const result = await service.list({ limit: 100 });
    const ours = result.items.filter((i) => i.aggregateId.startsWith(testPrefix));
    expect(ours.length).toBe(4);

    const inboundEvent = ours.find((e) => e.direction === 'inbound');
    expect(inboundEvent?.source).toBe('inbound');

    const outboundEvent = ours.find((e) => e.direction === 'outbound');
    expect(outboundEvent?.source).toBe('emitted');

    const changeEvent = ours.find((e) => e.direction === 'change');
    expect(changeEvent?.source).toBe('emitted');

    const nullDirEvent = ours.find((e) => e.direction === null);
    expect(nullDirEvent?.source).toBe('emitted');
  });

  it('preserves explicit metadata.source when present', async () => {
    await insertEvent({
      occurredAtMsAgo: 5_000,
      direction: 'outbound',
      metadata: { source: 'inbound' },
    });

    const result = await service.list({ limit: 100 });
    const ours = result.items.filter((i) => i.aggregateId.startsWith(testPrefix));
    expect(ours.length).toBe(1);
    expect(ours[0]?.direction).toBe('outbound');
    expect(ours[0]?.source).toBe('inbound');
  });
});
