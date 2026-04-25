/**
 * Unit tests for CrmFieldDiffer.
 *
 * Spec: /specs/2026-04-25-converge-crm-sync-on-subsystem.md §Design §1
 * Acceptance: AC#1 (no-op floor), AC#5 (cell-level idempotency).
 *
 * Coverage matrix:
 *   - column-only change → FieldDiff record with column entries
 *   - EAV-only change → FieldDiff with `fields` key
 *   - both → merged FieldDiff
 *   - neither → "noop"
 *   - existing=null → creation-style FieldDiff
 *   - numeric-string-tolerant comparator: '42' === 42 in EAV bag is noop
 */

import { describe, expect, it } from "bun:test";
import { DEFAULT_IGNORE, DeepEqualDiffer } from "@subsystems/sync";
import { CrmFieldDiffer } from "../crm-field-differ";

interface TestRecord extends Record<string, unknown> {
	type: "opportunity";
	externalId: string;
	name: string;
	amount: number | null;
	pipelineExternalId: string | null;
	fields: Record<string, unknown>;
}

function record(overrides: Partial<TestRecord> = {}): TestRecord {
	return {
		type: "opportunity",
		externalId: "deal-1",
		name: "Deal A",
		amount: 1000,
		pipelineExternalId: null,
		fields: {},
		...overrides,
	};
}

function makeDiffer(): CrmFieldDiffer<TestRecord> {
	const base = new DeepEqualDiffer<TestRecord>({
		ignore: [...DEFAULT_IGNORE, "pipelineExternalId"],
	});
	return new CrmFieldDiffer(base);
}

describe("CrmFieldDiffer", () => {
	it("returns 'noop' when columns AND fields are equal", () => {
		const differ = makeDiffer();
		const existing = record({ fields: { custom_a: "v" } });
		const incoming = record({ fields: { custom_a: "v" } });
		expect(differ.diff(existing, incoming)).toBe("noop");
	});

	it("returns FieldDiff with column entries when only columns changed", () => {
		const differ = makeDiffer();
		const existing = record({ name: "Old", fields: { c: 1 } });
		const incoming = record({ name: "New", fields: { c: 1 } });
		const result = differ.diff(existing, incoming);
		expect(result).not.toBe("noop");
		expect(result).toEqual({
			name: { from: "Old", to: "New" },
		});
	});

	it("returns FieldDiff with only `fields` entry when only EAV bag changed", () => {
		const differ = makeDiffer();
		const existing = record({ fields: { custom_a: "old" } });
		const incoming = record({ fields: { custom_a: "new" } });
		const result = differ.diff(existing, incoming);
		expect(result).not.toBe("noop");
		expect(result).toEqual({
			fields: {
				from: { custom_a: "old" },
				to: { custom_a: "new" },
			},
		});
	});

	it("returns merged FieldDiff when both columns and EAV bag changed", () => {
		const differ = makeDiffer();
		const existing = record({
			name: "Old",
			amount: 100,
			fields: { custom_a: "old" },
		});
		const incoming = record({
			name: "New",
			amount: 200,
			fields: { custom_a: "new" },
		});
		const result = differ.diff(existing, incoming);
		expect(result).not.toBe("noop");
		expect(result).toEqual({
			name: { from: "Old", to: "New" },
			amount: { from: 100, to: 200 },
			fields: {
				from: { custom_a: "old" },
				to: { custom_a: "new" },
			},
		});
	});

	it("returns creation-style FieldDiff when existing is null", () => {
		const differ = makeDiffer();
		const incoming = record({
			name: "New",
			amount: 500,
			fields: { custom_a: "v" },
		});
		const result = differ.diff(null, incoming);
		expect(result).not.toBe("noop");
		// Base differ emits column creates: skip nulls + ignore list.
		// `type`, `pipelineExternalId`, `fields` are in DEFAULT_IGNORE +
		// the configured per-entity ignore; they don't appear in column diff.
		// Wrapper appends `fields` entry since incoming bag is non-empty.
		expect(result).toEqual({
			externalId: { from: null, to: "deal-1" },
			name: { from: null, to: "New" },
			amount: { from: null, to: 500 },
			fields: {
				from: {},
				to: { custom_a: "v" },
			},
		});
	});

	it("treats numeric-string drift in EAV bag as equal (numeric-string tolerance)", () => {
		const differ = makeDiffer();
		const existing = record({ fields: { hs_object_id: "42" } });
		const incoming = record({ fields: { hs_object_id: 42 } });
		expect(differ.diff(existing, incoming)).toBe("noop");
	});

	it("respects column ignore list (pipelineExternalId is not flagged)", () => {
		const differ = makeDiffer();
		const existing = record({ pipelineExternalId: null, fields: {} });
		const incoming = record({ pipelineExternalId: "default", fields: {} });
		expect(differ.diff(existing, incoming)).toBe("noop");
	});

	it("includes column-level changes when EAV bag is also empty-equal", () => {
		const differ = makeDiffer();
		const existing = record({ amount: 100 });
		const incoming = record({ amount: 200 });
		const result = differ.diff(existing, incoming);
		expect(result).toEqual({
			amount: { from: 100, to: 200 },
		});
	});

	it("treats both undefined and missing EAV bags as equal-empty", () => {
		const differ = makeDiffer();
		const existing = record({ fields: undefined as unknown as Record<string, unknown> });
		const incoming = record({ fields: undefined as unknown as Record<string, unknown> });
		expect(differ.diff(existing, incoming)).toBe("noop");
	});
});
