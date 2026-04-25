/**
 * Behavior test for the audit-table lifecycle suppression carve-out.
 *
 * Mirror of the SyncRunService test — see that file for the design
 * rationale (protected flag → wire a real-shaped bus, assert no calls).
 *
 * Per spec/2026-04-25-converge-crm-sync-on-subsystem.md Step 0a.
 */
import { describe, expect, it, mock } from 'bun:test';
import { SyncSubscriptionService } from '../sync_subscription.service';
import type { SyncSubscriptionRepository } from '../sync_subscription.repository';
import type { SyncSubscription } from '../sync_subscription.entity';

function makeRow(overrides: Partial<SyncSubscription> = {}): SyncSubscription {
  return {
    id: 'sub-1',
    integrationId: 'int-1',
    adapter: 'hubspot-crm',
    domain: 'crm',
    externalRef: null,
    enabled: true,
    config: null,
    cursor: null,
    lastSyncAt: null,
    createdAt: new Date('2026-04-25T00:00:00Z'),
    updatedAt: new Date('2026-04-25T00:00:00Z'),
    ...overrides,
  };
}

function makeRepo(row: SyncSubscription): SyncSubscriptionRepository {
  return {
    create: mock(async (_input: Partial<SyncSubscription>) => row),
    update: mock(async (_id: string, _input: Partial<SyncSubscription>) => row),
    delete: mock(async (_id: string) => undefined),
    findById: mock(async (_id: string) => row),
  } as unknown as SyncSubscriptionRepository;
}

function makeBus() {
  return {
    publish: mock(async () => undefined),
    publishMany: mock(async () => undefined),
    subscribe: mock(() => () => undefined),
  };
}

function makeService(): { service: SyncSubscriptionService; bus: ReturnType<typeof makeBus> } {
  const repo = makeRepo(makeRow());
  const service = new SyncSubscriptionService(repo);
  const bus = makeBus();
  (service as unknown as { eventBus: ReturnType<typeof makeBus> }).eventBus = bus;
  return { service, bus };
}

describe('SyncSubscriptionService lifecycle suppression', () => {
  it('does not emit lifecycle events on create', async () => {
    const { service, bus } = makeService();
    await service.create({ integrationId: 'int-1', adapter: 'hubspot-crm', domain: 'crm', enabled: true });
    expect(bus.publish).not.toHaveBeenCalled();
    expect(bus.publishMany).not.toHaveBeenCalled();
  });

  it('does not emit cursor change events on update', async () => {
    const { service, bus } = makeService();
    // Cursor mutation is the high-volume path that motivates this carve-out.
    await service.update('sub-1', { cursor: { since: '2026-04-25T00:00:00Z' }, lastSyncAt: new Date() });
    expect(bus.publish).not.toHaveBeenCalled();
    expect(bus.publishMany).not.toHaveBeenCalled();
  });

  it('does not emit lifecycle events on delete', async () => {
    const { service, bus } = makeService();
    await service.delete('sub-1');
    expect(bus.publish).not.toHaveBeenCalled();
    expect(bus.publishMany).not.toHaveBeenCalled();
  });
});
