import { describe, expect, it } from 'bun:test';
import {
  buildChangeEvents,
  buildLifecycleEvent,
} from '../lifecycle-events';

describe('buildLifecycleEvent', () => {
  it('stamps metadata.direction="change" on the created event', () => {
    const event = buildLifecycleEvent('account', 'created', 'acc-1', {
      userId: 'user-42',
      name: 'Acme',
    });

    expect(event.type).toBe('account.created');
    expect(event.metadata?.['direction']).toBe('change');
    expect(event.metadata?.['category']).toBe('lifecycle');
  });

  it('derives tenantId from snapshot.userId', () => {
    const event = buildLifecycleEvent('contact', 'updated', 'c-1', {
      userId: 'user-7',
      email: 'a@b.co',
    });

    expect(event.metadata?.['tenantId']).toBe('user-7');
  });

  it('emits tenantId=null when snapshot has no userId', () => {
    const event = buildLifecycleEvent('integration', 'updated', 'int-1', {
      provider: 'salesforce',
      status: 'active',
    });

    expect(event.metadata?.['tenantId']).toBeNull();
  });

  it('emits tenantId=null when snapshot is undefined (no-snapshot path)', () => {
    // Reserved for the earlier `delete(id)` signature; the current
    // BaseService.delete fetches a snapshot pre-delete so this path is
    // now only reached by callers that deliberately omit the snapshot.
    const event = buildLifecycleEvent('opportunity', 'deleted', 'opp-1');

    expect(event.metadata?.['tenantId']).toBeNull();
    expect(event.metadata?.['direction']).toBe('change');
  });

  it('emits tenantId=null when snapshot.userId is not a string', () => {
    // Defensive: some entities may have a userId column that happens to
    // store a non-string (shouldn't happen, but the extractor must not
    // let a number through and break downstream string-typed consumers).
    const event = buildLifecycleEvent('thing', 'created', 't-1', {
      userId: 42 as unknown as string,
    });

    expect(event.metadata?.['tenantId']).toBeNull();
  });

  it('delete path with snapshot derives tenantId from the pre-delete row', () => {
    // Mirrors the BaseService.delete() flow — the caller fetches the row
    // pre-delete, passes the snapshot, and the event carries the tenantId.
    const event = buildLifecycleEvent('opportunity', 'deleted', 'opp-7', {
      userId: 'user-9',
      name: 'Acme deal',
    });

    expect(event.type).toBe('opportunity.deleted');
    expect(event.metadata?.['direction']).toBe('change');
    expect(event.metadata?.['tenantId']).toBe('user-9');
  });
});

describe('buildChangeEvents', () => {
  it('stamps direction="change" and tenantId on every field_changed event', () => {
    const events = buildChangeEvents(
      'account',
      'acc-1',
      [
        { field: 'name', oldValue: 'Old', newValue: 'New' },
        { field: 'tier', oldValue: 'bronze', newValue: 'silver' },
      ],
      { userId: 'user-42', name: 'New', tier: 'silver' },
    );

    expect(events).toHaveLength(2);
    for (const e of events) {
      expect(e.type).toBe('account.field_changed');
      expect(e.metadata?.['direction']).toBe('change');
      expect(e.metadata?.['tenantId']).toBe('user-42');
      expect(e.metadata?.['category']).toBe('change');
    }
  });

  it('emits tenantId=null when snapshot is omitted', () => {
    const events = buildChangeEvents('widget', 'w-1', [
      { field: 'color', oldValue: 'red', newValue: 'blue' },
    ]);

    expect(events[0]?.metadata?.['tenantId']).toBeNull();
    expect(events[0]?.metadata?.['direction']).toBe('change');
  });

  it('returns empty array when no changes supplied', () => {
    const events = buildChangeEvents('widget', 'w-1', [], { userId: 'u-1' });
    expect(events).toEqual([]);
  });
});
