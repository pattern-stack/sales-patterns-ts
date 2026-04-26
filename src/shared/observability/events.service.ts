/**
 * ObservabilityEventsService — list events from `domain_events` outbox.
 *
 * Backs `GET /api/observability/events`. Read-only.
 *
 * Filters:
 *   - rootRunId: jsonb path `metadata->>'rootRunId'` (correlation primitive,
 *     parent spec §3). Events emitted outside a JobRun context have no
 *     rootRunId and never match — this is intentional for MVP.
 *   - poolId: first-class `pool` column (indexed).
 *   - direction: first-class `direction` column.
 *   - since: `occurred_at >= $since` (default now - 1h).
 *   - cursor: keyset pagination on `occurred_at`. Events returned newest
 *     first; cursor is the `occurredAt` of the last row on a full page,
 *     consumed by the next request as `lt(occurredAt, cursor)`.
 *   - limit: 1..500, default 100.
 */
import { Inject, Injectable } from '@nestjs/common';
import { and, desc, eq, gte, lt, sql } from 'drizzle-orm';
import { DRIZZLE } from '@shared/constants/tokens';
import type { DrizzleClient } from '@shared/types/drizzle';
import { domainEvents } from '@shared/subsystems/events/domain-events.schema';
import type {
  EventView,
  EventsListQuery,
  EventsListResponse,
} from './dto/event-view.dto';

@Injectable()
export class ObservabilityEventsService {
  constructor(@Inject(DRIZZLE) private readonly db: DrizzleClient) {}

  async list(q: EventsListQuery): Promise<EventsListResponse> {
    const since = q.since
      ? new Date(q.since)
      : new Date(Date.now() - 60 * 60 * 1000);
    const cursor = q.cursor ? new Date(q.cursor) : null;

    const conditions = [gte(domainEvents.occurredAt, since)];
    if (cursor) conditions.push(lt(domainEvents.occurredAt, cursor));
    if (q.poolId) conditions.push(eq(domainEvents.pool, q.poolId));
    if (q.direction) conditions.push(eq(domainEvents.direction, q.direction));
    if (q.rootRunId) {
      conditions.push(
        sql`${domainEvents.metadata}->>'rootRunId' = ${q.rootRunId}`,
      );
    }

    const rows = await this.db
      .select({
        id: domainEvents.id,
        type: domainEvents.type,
        aggregateId: domainEvents.aggregateId,
        aggregateType: domainEvents.aggregateType,
        pool: domainEvents.pool,
        direction: domainEvents.direction,
        tenantId: domainEvents.tenantId,
        metadata: domainEvents.metadata,
        payload: domainEvents.payload,
        status: domainEvents.status,
        error: domainEvents.error,
        occurredAt: domainEvents.occurredAt,
        processedAt: domainEvents.processedAt,
      })
      .from(domainEvents)
      .where(and(...conditions))
      .orderBy(desc(domainEvents.occurredAt))
      .limit(q.limit);

    const items: EventView[] = rows.map((r) => ({
      id: r.id,
      type: r.type,
      aggregateId: r.aggregateId,
      aggregateType: r.aggregateType,
      pool: r.pool,
      direction: (r.direction as EventView['direction']) ?? null,
      tenantId: r.tenantId,
      rootRunId: (r.metadata?.['rootRunId'] as string | undefined) ?? null,
      source:
        (r.metadata?.['source'] as EventView['source']) ??
        (r.direction === 'inbound' ? 'inbound' : 'emitted'),
      status: r.status,
      error: r.error,
      payload: (r.payload as Record<string, unknown>) ?? {},
      metadata: (r.metadata as Record<string, unknown> | null) ?? null,
      occurredAt: r.occurredAt.toISOString(),
      processedAt: r.processedAt?.toISOString() ?? null,
    }));

    const lastItem = items[items.length - 1];
    const nextCursor =
      items.length === q.limit && lastItem ? lastItem.occurredAt : null;

    return {
      items,
      nextCursor,
      generatedAt: new Date().toISOString(),
    };
  }
}
