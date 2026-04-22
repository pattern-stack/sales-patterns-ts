import { describe, expect, it } from "bun:test";
import { DealState } from '@domain/crm/deal-state';
import { suggestDealState } from "@integrations/canonical/crm/suggest-deal-state";

describe("suggestCanonicalState", () => {
	// ── closed short-circuits ──────────────────────────────────────────────────

	it("closed + won → ClosedWon regardless of stage name", () => {
		expect(suggestDealState("anything", true, true)).toBe(
			DealState.ClosedWon,
		);
	});

	it("closed + not won → ClosedLost regardless of stage name", () => {
		expect(suggestDealState("anything", true, false)).toBe(
			DealState.ClosedLost,
		);
	});

	// ── Proposing ─────────────────────────────────────────────────────────────

	it("open, 'Proposal/Price Quote' → Proposing", () => {
		expect(suggestDealState("Proposal/Price Quote", false, false)).toBe(
			DealState.Proposing,
		);
	});

	// ── Negotiating ───────────────────────────────────────────────────────────

	it("open, 'Negotiation' → Negotiating", () => {
		expect(suggestDealState("Negotiation", false, false)).toBe(
			DealState.Negotiating,
		);
	});

	it("open, 'Contract Sent' → Negotiating (contract alternative)", () => {
		expect(suggestDealState("Contract Sent", false, false)).toBe(
			DealState.Negotiating,
		);
	});

	it("open, 'contractsent' (HubSpot lowercase) → Negotiating", () => {
		expect(suggestDealState("contractsent", false, false)).toBe(
			DealState.Negotiating,
		);
	});

	// ── Qualifying ────────────────────────────────────────────────────────────

	it("open, 'Prospecting' → Qualifying", () => {
		expect(suggestDealState("Prospecting", false, false)).toBe(
			DealState.Qualifying,
		);
	});

	it("open, 'Qualification' → Qualifying", () => {
		expect(suggestDealState("Qualification", false, false)).toBe(
			DealState.Qualifying,
		);
	});

	it("open, 'Qualify' → Qualifying", () => {
		expect(suggestDealState("Qualify", false, false)).toBe(
			DealState.Qualifying,
		);
	});

	it("open, 'qualifiedtobuy' (HubSpot lowercase) → Qualifying [HS-9 regression fix]", () => {
		// Previously matched /(qualify)/ which did NOT match 'qualifiedto'.
		// Fixed by broadening to /(qualif)/ which subsumes qualifiedtobuy.
		expect(suggestDealState("qualifiedtobuy", false, false)).toBe(
			DealState.Qualifying,
		);
	});

	// ── Developing (fallback) ─────────────────────────────────────────────────

	it("open, 'appointmentscheduled' (HubSpot lowercase) → Developing", () => {
		expect(suggestDealState("appointmentscheduled", false, false)).toBe(
			DealState.Developing,
		);
	});

	it("open, 'Discovery' (unmatched) → Developing", () => {
		expect(suggestDealState("Discovery", false, false)).toBe(
			DealState.Developing,
		);
	});

	it("open, empty string → Developing (default branch)", () => {
		expect(suggestDealState("", false, false)).toBe(
			DealState.Developing,
		);
	});
});
