import type { CrmEntityType } from '@integrations/ports/crm-types';
import type { CrmEntityGraph } from './crm-entity-graph';

/**
 * Kahn's algorithm — ordered entity list so parents sync before dependents.
 *
 * Self-referencing edges (account → account) are skipped for ordering purposes.
 * Self-FK resolution is handled at sync time by a second pass after the
 * initial insert sets externalId → id lookups (account parentAccountExternalId
 * resolves to a prior-synced row).
 *
 * Throws on a cyclic graph between distinct entity types — the CRM graph is
 * static + domain-owned, so cycles would be a code bug, not a runtime edge case.
 */
export function topologicalSort(graph: CrmEntityGraph): CrmEntityType[] {
  const indegree = new Map<CrmEntityType, number>();
  for (const e of graph.entities) indegree.set(e, 0);
  for (const edge of graph.edges) {
    if (edge.from === edge.to) continue; // self-ref is handled inline during sync
    indegree.set(edge.to, (indegree.get(edge.to) ?? 0) + 1);
  }

  const queue: CrmEntityType[] = [];
  for (const [node, d] of indegree) {
    if (d === 0) queue.push(node);
  }

  const order: CrmEntityType[] = [];
  while (queue.length > 0) {
    const node = queue.shift();
    if (!node) break;
    order.push(node);
    for (const edge of graph.edges) {
      if (edge.from !== node || edge.to === edge.from) continue;
      const next = indegree.get(edge.to);
      if (next === undefined) continue;
      const decremented = next - 1;
      indegree.set(edge.to, decremented);
      if (decremented === 0) queue.push(edge.to);
    }
  }

  if (order.length !== graph.entities.length) {
    throw new Error('CRM_ENTITY_GRAPH has a cycle — static graph should be acyclic');
  }
  return order;
}
