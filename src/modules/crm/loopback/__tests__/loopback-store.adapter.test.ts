/**
 * Unit tests for LoopbackStoreAdapter.
 *
 * Tests the upstream `ILoopbackFingerprintStore<T>` interface adapter that
 * wraps dealbrain's `StubLoopbackFingerprintStore` (check/clear interface)
 * in the `isEchoOfOwnWrite` interface required by `createLoopbackMiddleware`
 * (#226-5, ADR-033).
 */

import { describe, expect, it } from "bun:test";
import { StubLoopbackFingerprintStore } from "../loopback-fingerprint.store";
import { LoopbackStoreAdapter } from "../loopback-store.adapter";
import { fingerprintFields } from "../fingerprint";

function makeRecord(name: string): Record<string, unknown> {
	return { name, amount: 1000, stage: "qualifying" };
}

describe("LoopbackStoreAdapter", () => {
	it("returns false when no fingerprint is stored for the record", async () => {
		const inner = new StubLoopbackFingerprintStore();
		const adapter = new LoopbackStoreAdapter<Record<string, unknown>>(
			inner,
			"opportunity",
		);

		const record = makeRecord("Deal A");
		const result = await adapter.isEchoOfOwnWrite(
			"opportunity",
			"ext-1",
			record,
		);

		expect(result).toBe(false);
	});

	it("returns true and clears store when fingerprint matches", async () => {
		const inner = new StubLoopbackFingerprintStore();
		const record = makeRecord("Deal B");
		const fp = fingerprintFields(record);

		// Simulate: we wrote this record, so the fingerprint is stored.
		await inner.record("opportunity", "ext-2", fp);

		const adapter = new LoopbackStoreAdapter<Record<string, unknown>>(
			inner,
			"opportunity",
		);

		const result = await adapter.isEchoOfOwnWrite(
			"opportunity",
			"ext-2",
			record,
		);

		expect(result).toBe(true);

		// Single-shot: cleared after first match.
		const afterClear = await inner.check("opportunity", "ext-2");
		expect(afterClear).toBeNull();
	});

	it("returns false when fingerprint does not match (legitimate external edit)", async () => {
		const inner = new StubLoopbackFingerprintStore();
		const originalRecord = makeRecord("Deal C");
		const editedRecord = { ...originalRecord, amount: 9999 };

		const fp = fingerprintFields(originalRecord);
		await inner.record("opportunity", "ext-3", fp);

		const adapter = new LoopbackStoreAdapter<Record<string, unknown>>(
			inner,
			"opportunity",
		);

		// Incoming record has different amount — not our echo.
		const result = await adapter.isEchoOfOwnWrite(
			"opportunity",
			"ext-3",
			editedRecord,
		);

		expect(result).toBe(false);

		// Store entry NOT cleared (only clears on match).
		const stored = await inner.check("opportunity", "ext-3");
		expect(stored).not.toBeNull();
	});

	it("returns false for a different externalId even with matching fingerprint", async () => {
		const inner = new StubLoopbackFingerprintStore();
		const record = makeRecord("Deal D");
		const fp = fingerprintFields(record);

		await inner.record("opportunity", "ext-4", fp);

		const adapter = new LoopbackStoreAdapter<Record<string, unknown>>(
			inner,
			"opportunity",
		);

		// Same record fingerprint but different externalId — not our echo.
		const result = await adapter.isEchoOfOwnWrite(
			"opportunity",
			"ext-other",
			record,
		);

		expect(result).toBe(false);
	});

	it("uses constructor entityType over the argument entityType", async () => {
		const inner = new StubLoopbackFingerprintStore();
		const record = makeRecord("Deal E");
		const fp = fingerprintFields(record);

		// Stored under 'opportunity'
		await inner.record("opportunity", "ext-5", fp);

		// Adapter is constructed for 'opportunity' but called with 'contact'
		// (constructor wins — this is the spec behavior: adapter binds entity type at construction).
		const adapter = new LoopbackStoreAdapter<Record<string, unknown>>(
			inner,
			"opportunity",
		);

		const result = await adapter.isEchoOfOwnWrite("contact", "ext-5", record);

		// Constructor entityType ('opportunity') is used — fingerprint matches.
		expect(result).toBe(true);
	});
});
