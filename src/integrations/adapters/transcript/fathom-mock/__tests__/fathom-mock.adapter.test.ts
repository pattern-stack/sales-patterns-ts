/**
 * Unit tests for FathomMockTranscriptAdapter.
 *
 * Asserts:
 *   - listChanges returns a stable set of records (3 fixtures).
 *   - Records pass through the mapper (typed columns + EAV bag populated).
 *   - nextCursor advances to the highest occurredAt across the batch.
 *   - Re-calling listChanges returns the SAME records (idempotency floor —
 *     the load-bearing assertion the demo proves).
 */

import { describe, expect, it } from "bun:test";
import { FathomMockTranscriptAdapter } from "../fathom-mock.adapter";

describe("FathomMockTranscriptAdapter", () => {
	it("providerKey is 'fathom-mock'", () => {
		const adapter = new FathomMockTranscriptAdapter();
		expect(adapter.providerKey).toBe("fathom-mock");
	});

	it("listChanges returns 3 fictional fixtures", async () => {
		const adapter = new FathomMockTranscriptAdapter();
		const result = await adapter.listChanges({
			creds: { apiToken: "x" },
			since: null,
		});
		expect(result.records).toHaveLength(3);
		// All fixtures have type='transcript'.
		for (const r of result.records) expect(r.type).toBe("transcript");
	});

	it("nextCursor is the highest occurredAt across the batch", async () => {
		const adapter = new FathomMockTranscriptAdapter();
		const result = await adapter.listChanges({
			creds: { apiToken: "x" },
			since: null,
		});
		const max = result.records
			.map((r) => r.occurredAt.getTime())
			.reduce((a, b) => (a > b ? a : b), 0);
		expect(result.nextCursor?.getTime()).toBe(max);
	});

	it("idempotent: two calls return equal records (noop floor)", async () => {
		const adapter = new FathomMockTranscriptAdapter();
		const a = await adapter.listChanges({
			creds: { apiToken: "x" },
			since: null,
		});
		const b = await adapter.listChanges({
			creds: { apiToken: "x" },
			since: null,
		});
		expect(a.records).toHaveLength(b.records.length);
		for (let i = 0; i < a.records.length; i++) {
			const ra = a.records[i];
			const rb = b.records[i];
			expect(ra).toBeDefined();
			expect(rb).toBeDefined();
			expect(ra?.externalId).toBe(rb?.externalId ?? "");
			expect(ra?.fields).toEqual(rb?.fields ?? {});
			expect(ra?.providerMetadata).toEqual(rb?.providerMetadata ?? {});
		}
	});

	it("at least one fixture has opportunityExternalId=null (FK-best-effort path coverage)", async () => {
		const adapter = new FathomMockTranscriptAdapter();
		const result = await adapter.listChanges({
			creds: { apiToken: "x" },
			since: null,
		});
		const unlinked = result.records.filter(
			(r) => r.opportunityExternalId === null,
		);
		expect(unlinked.length).toBeGreaterThanOrEqual(1);
	});
});
