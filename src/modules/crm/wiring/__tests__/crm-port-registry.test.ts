import { describe, expect, it } from "bun:test";
import { CRM_ADAPTER_DOMAINS } from "../../constants/adapter-domains";
import type { ICrmPort } from "../../ports/crm.port";

// ── helpers ──────────────────────────────────────────────────────

function makeAdapter(label: string): ICrmPort {
	return { _label: label } as unknown as ICrmPort;
}

/**
 * Pure registry-builder extracted from CrmModule.CRM_PORT_REGISTRY factory.
 * The factory itself can't be unit-tested in isolation (it's wired into NestJS
 * DI), so we test the same conditional logic here with fakes.
 */
function buildRegistry(
	sfdc: ICrmPort,
	hs: ICrmPort,
	hubSpotConfigured: boolean,
): Map<string, ICrmPort> {
	const registry = new Map<string, ICrmPort>([
		[CRM_ADAPTER_DOMAINS.SalesforceCrm, sfdc],
	]);
	if (hubSpotConfigured) {
		registry.set(CRM_ADAPTER_DOMAINS.HubspotCrm, hs);
	}
	return registry;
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
		const registry = buildRegistry(sfdc, hs, true);
		expect(dispatchFromRegistry(registry, "salesforce-crm")).toBe(sfdc);
	});

	it("returns HubSpotCrmAdapter for 'hubspot-crm'", () => {
		const registry = buildRegistry(sfdc, hs, true);
		expect(dispatchFromRegistry(registry, "hubspot-crm")).toBe(hs);
	});

	it("throws on unknown provider", () => {
		const registry = buildRegistry(sfdc, hs, true);
		expect(() => dispatchFromRegistry(registry, "unknown-crm")).toThrow(
			"No CRM adapter registered for provider 'unknown-crm'",
		);
	});

	it("error message includes known providers", () => {
		const registry = buildRegistry(sfdc, hs, true);
		expect(() => dispatchFromRegistry(registry, "unknown-crm")).toThrow(
			"salesforce-crm",
		);
	});
});

describe("CRM_PORT_REGISTRY env-gating", () => {
	const sfdc = makeAdapter("salesforce");
	const hs = makeAdapter("hubspot");

	it("excludes HubSpot when not configured", () => {
		const registry = buildRegistry(sfdc, hs, false);
		expect(registry.has("hubspot-crm")).toBe(false);
		expect(registry.has("salesforce-crm")).toBe(true);
	});

	it("includes HubSpot when configured", () => {
		const registry = buildRegistry(sfdc, hs, true);
		expect(registry.has("hubspot-crm")).toBe(true);
	});

	it("throws when HubSpot integration row exists but env not set", () => {
		const registry = buildRegistry(sfdc, hs, false);
		expect(() => dispatchFromRegistry(registry, "hubspot-crm")).toThrow(
			"No CRM adapter registered for provider 'hubspot-crm'",
		);
	});
});
