/**
 * Behavior test for the audit-table lifecycle suppression carve-out.
 *
 * `SyncRunService.emitLifecycleEvents` is `protected`, so we can't read
 * it directly. Instead we wire a real-shaped event-bus mock through the
 * `@Optional() @Inject(EVENT_BUS)` field, perform CRUD, and assert the
 * bus was never called. That's the property we actually care about — and
 * it locks in regression protection if a future refactor flips the flag.
 *
 * Per spec/2026-04-25-converge-crm-sync-on-subsystem.md Step 0a.
 */
import { describe, expect, it, mock } from 'bun:test';
import { SyncRunService } from '../sync_run.service';
import type { SyncRunRepository } from '../sync_run.repository';
import type { SyncRun } from '../sync_run.entity';

function makeRow(overrides: Partial<SyncRun> = {}): SyncRun {
  return {
    id: 'run-1',
    integrationId: 'int-1',
    subscriptionId: null,
    provider: 'hubspot-crm',
    direction: 'inbound',
    action: 'sync',
    entityType: 'opportunity',
    status: 'success',
    recordsFound: 0,
    recordsProcessed: 0,
    cursorBefore: null,
    cursorAfter: null,
    durationMs: 12,
    error: null,
    startedAt: new Date('2026-04-25T00:00:00Z'),
    completedAt: new Date('2026-04-25T00:00:01Z'),
    ...overrides,
  };
}

function makeRepo(row: SyncRun): SyncRunRepository {
  return {
    create: mock(async (_input: Partial<SyncRun>) => row),
    update: mock(async (_id: string, _input: Partial<SyncRun>) => row),
    delete: mock(async (_id: string) => undefined),
    findById: mock(async (_id: string) => row),
  } as unknown as SyncRunRepository;
}

function makeBus() {
  return {
    publish: mock(async () => undefined),
    publishMany: mock(async () => undefined),
    subscribe: mock(() => () => undefined),
  };
}

function makeService(): { service: SyncRunService; bus: ReturnType<typeof makeBus> } {
  const repo = makeRepo(makeRow());
  const service = new SyncRunService(repo);
  const bus = makeBus();
  // Field is @Optional() — assigning post-construction mirrors what the DI
  // container would do at runtime when EventsModule is registered.
  (service as unknown as { eventBus: ReturnType<typeof makeBus> }).eventBus = bus;
  return { service, bus };
}

describe('SyncRunService lifecycle suppression', () => {
  it('does not emit lifecycle events on create', async () => {
    const { service, bus } = makeService();
    await service.create({ provider: 'hubspot-crm', direction: 'inbound', action: 'sync', status: 'success', recordsFound: 0, recordsProcessed: 0, startedAt: new Date() });
    expect(bus.publish).not.toHaveBeenCalled();
    expect(bus.publishMany).not.toHaveBeenCalled();
  });

  it('does not emit lifecycle or change events on update', async () => {
    const { service, bus } = makeService();
    await service.update('run-1', { status: 'failed', error: 'boom' });
    expect(bus.publish).not.toHaveBeenCalled();
    expect(bus.publishMany).not.toHaveBeenCalled();
  });

  it('does not emit lifecycle events on delete', async () => {
    const { service, bus } = makeService();
    await service.delete('run-1');
    expect(bus.publish).not.toHaveBeenCalled();
    expect(bus.publishMany).not.toHaveBeenCalled();
  });
});
