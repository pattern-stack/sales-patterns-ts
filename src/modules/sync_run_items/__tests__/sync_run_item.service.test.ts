/**
 * Behavior test for the audit-table lifecycle suppression carve-out.
 *
 * Mirror of the SyncRunService test — see that file for the design
 * rationale (protected flag → wire a real-shaped bus, assert no calls).
 *
 * Per spec/2026-04-25-converge-crm-sync-on-subsystem.md Step 0a.
 */
import { describe, expect, it, mock } from 'bun:test';
import { SyncRunItemService } from '../sync_run_item.service';
import type { SyncRunItemRepository } from '../sync_run_item.repository';
import type { SyncRunItem } from '../sync_run_item.entity';

function makeRow(overrides: Partial<SyncRunItem> = {}): SyncRunItem {
  return {
    id: 'item-1',
    syncRunId: 'run-1',
    entityType: 'opportunity',
    externalId: 'ext-1',
    localId: null,
    operation: 'create',
    status: 'success',
    changedFields: [],
    title: null,
    error: null,
    createdAt: new Date('2026-04-25T00:00:00Z'),
    ...overrides,
  };
}

function makeRepo(row: SyncRunItem): SyncRunItemRepository {
  return {
    create: mock(async (_input: Partial<SyncRunItem>) => row),
    update: mock(async (_id: string, _input: Partial<SyncRunItem>) => row),
    delete: mock(async (_id: string) => undefined),
    findById: mock(async (_id: string) => row),
  } as unknown as SyncRunItemRepository;
}

function makeBus() {
  return {
    publish: mock(async () => undefined),
    publishMany: mock(async () => undefined),
    subscribe: mock(() => () => undefined),
  };
}

function makeService(): { service: SyncRunItemService; bus: ReturnType<typeof makeBus> } {
  const repo = makeRepo(makeRow());
  const service = new SyncRunItemService(repo);
  const bus = makeBus();
  (service as unknown as { eventBus: ReturnType<typeof makeBus> }).eventBus = bus;
  return { service, bus };
}

describe('SyncRunItemService lifecycle suppression', () => {
  it('does not emit lifecycle events on create', async () => {
    const { service, bus } = makeService();
    await service.create({
      syncRunId: 'run-1',
      entityType: 'opportunity',
      externalId: 'ext-1',
      operation: 'create',
      status: 'success',
      changedFields: [],
      createdAt: new Date(),
    });
    expect(bus.publish).not.toHaveBeenCalled();
    expect(bus.publishMany).not.toHaveBeenCalled();
  });

  it('does not emit lifecycle or change events on update', async () => {
    const { service, bus } = makeService();
    await service.update('item-1', { status: 'failed', error: 'boom' });
    expect(bus.publish).not.toHaveBeenCalled();
    expect(bus.publishMany).not.toHaveBeenCalled();
  });

  it('does not emit lifecycle events on delete', async () => {
    const { service, bus } = makeService();
    await service.delete('item-1');
    expect(bus.publish).not.toHaveBeenCalled();
    expect(bus.publishMany).not.toHaveBeenCalled();
  });
});
