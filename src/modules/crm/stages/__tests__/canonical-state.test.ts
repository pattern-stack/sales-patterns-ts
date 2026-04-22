import { describe, expect, it } from "bun:test";
import { CanonicalStageState } from '@integrations/ports/crm-types';
import { suggestCanonicalState } from "@integrations/canonical/crm/canonical-state";

describe("suggestCanonicalState", () => {
	// ── closed short-circuits ──────────────────────────────────────────────────

	it("closed + won → ClosedWon regardless of stage name", () => {
		expect(suggestCanonicalState("anything", true, true)).toBe(
			CanonicalStageState.ClosedWon,
		);
	});

	it("closed + not won → ClosedLost regardless of stage name", () => {
		expect(suggestCanonicalState("anything", true, false)).toBe(
			CanonicalStageState.ClosedLost,
		);
	});

	// ── Proposing ─────────────────────────────────────────────────────────────

	it("open, 'Proposal/Price Quote' → Proposing", () => {
		expect(suggestCanonicalState("Proposal/Price Quote", false, false)).toBe(
			CanonicalStageState.Proposing,
		);
	});

	// ── Negotiating ───────────────────────────────────────────────────────────

	it("open, 'Negotiation' → Negotiating", () => {
		expect(suggestCanonicalState("Negotiation", false, false)).toBe(
			CanonicalStageState.Negotiating,
		);
	});

	it("open, 'Contract Sent' → Negotiating (contract alternative)", () => {
		expect(suggestCanonicalState("Contract Sent", false, false)).toBe(
			CanonicalStageState.Negotiating,
		);
	});

	it("open, 'contractsent' (HubSpot lowercase) → Negotiating", () => {
		expect(suggestCanonicalState("contractsent", false, false)).toBe(
			CanonicalStageState.Negotiating,
		);
	});

	// ── Qualifying ────────────────────────────────────────────────────────────

	it("open, 'Prospecting' → Qualifying", () => {
		expect(suggestCanonicalState("Prospecting", false, false)).toBe(
			CanonicalStageState.Qualifying,
		);
	});

	it("open, 'Qualification' → Qualifying", () => {
		expect(suggestCanonicalState("Qualification", false, false)).toBe(
			CanonicalStageState.Qualifying,
		);
	});

	it("open, 'Qualify' → Qualifying", () => {
		expect(suggestCanonicalState("Qualify", false, false)).toBe(
			CanonicalStageState.Qualifying,
		);
	});

	it("open, 'qualifiedtobuy' (HubSpot lowercase) → Qualifying [HS-9 regression fix]", () => {
		// Previously matched /(qualify)/ which did NOT match 'qualifiedto'.
		// Fixed by broadening to /(qualif)/ which subsumes qualifiedtobuy.
		expect(suggestCanonicalState("qualifiedtobuy", false, false)).toBe(
			CanonicalStageState.Qualifying,
		);
	});

	// ── Developing (fallback) ─────────────────────────────────────────────────

	it("open, 'appointmentscheduled' (HubSpot lowercase) → Developing", () => {
		expect(suggestCanonicalState("appointmentscheduled", false, false)).toBe(
			CanonicalStageState.Developing,
		);
	});

	it("open, 'Discovery' (unmatched) → Developing", () => {
		expect(suggestCanonicalState("Discovery", false, false)).toBe(
			CanonicalStageState.Developing,
		);
	});

	it("open, empty string → Developing (default branch)", () => {
		expect(suggestCanonicalState("", false, false)).toBe(
			CanonicalStageState.Developing,
		);
	});
});
