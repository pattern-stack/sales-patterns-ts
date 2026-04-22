/**
 * Regression fence for BRIDGE-D item 2 — BaseService.delete() lifecycle
 * emission path. Two paths matter:
 *
 *   (i) entity without emits (no entityName, no eventBus) — plain UPDATE,
 *       no pre-delete fetch, no event.
 *  (ii) entity with emits — fetch-before-delete happens, lifecycle event
 *       fires with direction='change' and tenantId from snapshot.userId.
 *
 * We drive BaseService with hand-rolled in-memory fakes for the repo and
 * event bus so the test stays fast and focused on the gating logic rather
 * than Drizzle / Nest DI plumbing.
 */
import { describe, expect, it } from 'bun:test';
import { BaseService, type IBaseRepository } from '../base-service';
import type { DomainEvent, IEventBus } from '../../subsystems/events/event-bus.protocol';

type Row = { id: string; userId?: string; name: string };

class FakeRepo implements IBaseRepository<Row> {
  public readonly rows = new Map<string, Row>();
  public findByIdCalls = 0;
  public deleteCalls = 0;

  async findById(id: string): Promise<Row | null> {
    this.findByIdCalls += 1;
    return this.rows.get(id) ?? null;
  }
  async findByIds(): Promise<Row[]> {
    throw new Error('unused');
  }
  async list(): Promise<Row[]> {
    throw new Error('unused');
  }
  async count(): Promise<number> {
    throw new Error('unused');
  }
  async exists(): Promise<boolean> {
    throw new Error('unused');
  }
  async create(input: Partial<Row>): Promise<Row> {
    const row = { id: input.id!, userId: input.userId, name: input.name! };
    this.rows.set(row.id, row);
    return row;
  }
  async update(id: string, input: Partial<Row>): Promise<Row> {
    const cur = this.rows.get(id)!;
    const next = { ...cur, ...input };
    this.rows.set(id, next);
    return next;
  }
  async delete(id: string): Promise<void> {
    this.deleteCalls += 1;
    this.rows.delete(id);
  }
}

class FakeEventBus implements IEventBus {
  public published: DomainEvent[] = [];
  async publish(event: DomainEvent): Promise<void> {
    this.published.push(event);
  }
  async publishMany(events: DomainEvent[]): Promise<void> {
    this.published.push(...events);
  }
  async findById(): Promise<DomainEvent | null> {
    return null;
  }
  subscribe(): () => void {
    return () => undefined;
  }
}

class TestServiceSilent extends BaseService<FakeRepo, Row> {
  // entityName unset → _shouldEmit() returns false regardless of eventBus.
}

class TestServiceEmitting extends BaseService<FakeRepo, Row> {
  constructor(repo: FakeRepo, bus: IEventBus) {
    super(repo);
    // Mirror how generated services set these — protected members assigned
    // post-super() via Nest property injection.
    (this as unknown as { entityName: string }).entityName = 'widget';
    (this as unknown as { eventBus: IEventBus }).eventBus = bus;
  }
}

function waitForMicrotasks(): Promise<void> {
  // BaseService uses `void emitSafely(...)` (fire-and-forget). One macrotask
  // flushes any queued await inside emitSafely.
  return new Promise((resolve) => setTimeout(resolve, 0));
}

describe('BaseService.delete — lifecycle gating', () => {
  it('entity without emits: no pre-delete fetch, no event published', async () => {
    const repo = new FakeRepo();
    await repo.create({ id: 'w-1', userId: 'u-1', name: 'thing' });
    const svc = new TestServiceSilent(repo);

    await svc.delete('w-1');
    await waitForMicrotasks();

    expect(repo.deleteCalls).toBe(1);
    expect(repo.findByIdCalls).toBe(0);
    expect(repo.rows.has('w-1')).toBe(false);
  });

  it('entity with emits: pre-delete fetch occurs, event carries direction + tenantId', async () => {
    const repo = new FakeRepo();
    await repo.create({ id: 'w-2', userId: 'user-9', name: 'thing' });
    const bus = new FakeEventBus();
    const svc = new TestServiceEmitting(repo, bus);

    await svc.delete('w-2');
    await waitForMicrotasks();

    expect(repo.findByIdCalls).toBe(1);
    expect(repo.deleteCalls).toBe(1);
    expect(bus.published).toHaveLength(1);

    const event = bus.published[0]!;
    expect(event.type).toBe('widget.deleted');
    expect(event.metadata?.['direction']).toBe('change');
    expect(event.metadata?.['tenantId']).toBe('user-9');
  });

  it('entity with emits but missing row: fetch runs, event fires without tenantId', async () => {
    // Defensive: if the row vanished between the caller and the service,
    // delete() still completes cleanly and emits an event with a null
    // tenantId (no snapshot available).
    const repo = new FakeRepo();
    const bus = new FakeEventBus();
    const svc = new TestServiceEmitting(repo, bus);

    await svc.delete('missing');
    await waitForMicrotasks();

    expect(repo.findByIdCalls).toBe(1);
    expect(bus.published).toHaveLength(1);
    expect(bus.published[0]!.metadata?.['tenantId']).toBeNull();
    expect(bus.published[0]!.metadata?.['direction']).toBe('change');
  });
});
