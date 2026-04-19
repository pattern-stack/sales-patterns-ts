import { describe, expect, it } from 'bun:test';
import { CRM_ENTITY_GRAPH } from '../../graph/crm-entity-graph';
import { topologicalSort } from '../../graph/topological-sort';

describe('topologicalSort', () => {
  it('orders CRM_ENTITY_GRAPH with account before its dependents', () => {
    const order = topologicalSort(CRM_ENTITY_GRAPH);
    expect(order).toHaveLength(3);
    const idx = (e: string) => order.indexOf(e as (typeof order)[number]);
    expect(idx('account')).toBeLessThan(idx('contact'));
    expect(idx('account')).toBeLessThan(idx('opportunity'));
  });

  it('ignores self-referencing edges when computing order', () => {
    const order = topologicalSort({
      entities: ['account'],
      edges: [{ from: 'account', to: 'account', fk: 'parentAccountExternalId' }],
      associations: [],
    });
    expect(order).toEqual(['account']);
  });

  it('throws on a real cycle between distinct entities', () => {
    expect(() =>
      topologicalSort({
        entities: ['account', 'contact'],
        edges: [
          { from: 'account', to: 'contact', fk: 'accountExternalId' },
          { from: 'contact', to: 'account', fk: 'primaryContactExternalId' },
        ],
        associations: [],
      }),
    ).toThrow(/cycle/);
  });
});
