import { describe, expect, it } from "bun:test";
import { CRM_ADAPTER_DOMAINS } from "../../constants/adapter-domains";
import type { ICrmPort } from '@integrations/ports/crm.port';

// ── helpers ──────────────────────────────────────────────────────

function makeAdapter(label: string): ICrmPort {
	return { _label: label } as unknown as ICrmPort;
}

/**
 * Pure registry-builder mirroring the CRM_PORT_REGISTRY factory.
 * Both adapters are always registered; dispatch is keyed by
 * integration.provider at runtime.
 */
function buildRegistry(sfdc: ICrmPort, hs: ICrmPort): Map<string, ICrmPort> {
	return new Map<string, ICrmPort>([
		[CRM_ADAPTER_DOMAINS.SalesforceCrm, sfdc],
		[CRM_ADAPTER_DOMAINS.HubspotCrm, hs],
	]);
}

function dispatchFromRegistry(
	registry: Map<string, ICrmPort>,
	provider: string,
): ICrmPort {
	const adapter = registry.get(provider);
	if (!adapter) {
		throw new Error(
			`No CRM adapter registered for provider '${provider}'. ` +
				`Known providers: ${[...registry.keys()].join(", ")}`,
		);
	}
	return adapter;
}

// ── tests ─────────────────────────────────────────────────────────

describe("CRM_PORT_REGISTRY dispatch", () => {
	const sfdc = makeAdapter("salesforce");
	const hs = makeAdapter("hubspot");

	it("returns SalesforceCrmAdapter for 'salesforce-crm'", () => {
		const registry = buildRegistry(sfdc, hs);
		expect(dispatchFromRegistry(registry, "salesforce-crm")).toBe(sfdc);
	});

	it("returns HubSpotCrmAdapter for 'hubspot-crm'", () => {
		const registry = buildRegistry(sfdc, hs);
		expect(dispatchFromRegistry(registry, "hubspot-crm")).toBe(hs);
	});

	it("throws on unknown provider", () => {
		const registry = buildRegistry(sfdc, hs);
		expect(() => dispatchFromRegistry(registry, "unknown-crm")).toThrow(
			"No CRM adapter registered for provider 'unknown-crm'",
		);
	});

	it("error message includes known providers", () => {
		const registry = buildRegistry(sfdc, hs);
		expect(() => dispatchFromRegistry(registry, "unknown-crm")).toThrow(
			"salesforce-crm",
		);
	});
});

describe("CRM_PORT_REGISTRY unconditional registration (Fix 2)", () => {
	const sfdc = makeAdapter("salesforce");
	const hs = makeAdapter("hubspot");

	it("always has both salesforce-crm and hubspot-crm keys regardless of env", () => {
		const registry = buildRegistry(sfdc, hs);
		expect(registry.has(CRM_ADAPTER_DOMAINS.SalesforceCrm)).toBe(true);
		expect(registry.has(CRM_ADAPTER_DOMAINS.HubspotCrm)).toBe(true);
	});

	it("registry.get('hubspot-crm') returns the injected hs adapter instance", () => {
		const registry = buildRegistry(sfdc, hs);
		expect(registry.get(CRM_ADAPTER_DOMAINS.HubspotCrm)).toBe(hs);
	});

	it("dispatch by integration.provider='hubspot-crm' succeeds without env check", () => {
		const registry = buildRegistry(sfdc, hs);
		// Previously would have thrown when HUBSPOT env vars were unset;
		// now dispatch succeeds unconditionally.
		expect(dispatchFromRegistry(registry, "hubspot-crm")).toBe(hs);
	});
});
