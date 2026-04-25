/**
 * Topo-sort determinism guard for CRM_ENTITY_GRAPH.
 *
 * Spec: /specs/2026-04-25-converge-crm-sync-on-subsystem.md §Design Phase 1b
 * Step 5 — orchestrator depends on a stable parents-before-dependents
 * ordering. Per-record FK resolution invariant: account → contact →
 * opportunity. If the graph or sort algorithm changes the order, sinks
 * downstream lose their best-effort accountId resolution and silently
 * write null FKs.
 *
 * This test pins the order. If a future graph edit legitimately swaps
 * contact ↔ opportunity, update this assertion intentionally.
 */

import { describe, expect, it } from "bun:test";
import { CRM_ENTITY_GRAPH } from "../crm-entity-graph";
import { topologicalSort } from "../topological-sort";

describe("topologicalSort(CRM_ENTITY_GRAPH)", () => {
	it("returns ['account', 'contact', 'opportunity']", () => {
		const order = topologicalSort(CRM_ENTITY_GRAPH);
		expect(order).toEqual(["account", "contact", "opportunity"]);
	});

	it("places account first (account → contact + account → opportunity FKs require it)", () => {
		const order = topologicalSort(CRM_ENTITY_GRAPH);
		expect(order[0]).toBe("account");
	});

	it("returns the same length as graph.entities (no skipped nodes)", () => {
		const order = topologicalSort(CRM_ENTITY_GRAPH);
		expect(order).toHaveLength(CRM_ENTITY_GRAPH.entities.length);
	});

	it("is deterministic across calls (no Map iteration order leak)", () => {
		const a = topologicalSort(CRM_ENTITY_GRAPH);
		const b = topologicalSort(CRM_ENTITY_GRAPH);
		expect(a).toEqual(b);
	});
});
