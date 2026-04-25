/**
 * Unit tests for CrmAssociationPostPass.
 *
 * Spec: /specs/2026-04-25-converge-crm-sync-on-subsystem.md §Design Phase 1b
 * Step 4a (R1 #11). Mirrors the original `syncOpportunityContacts` path the
 * legacy use case ran inline: adapter.syncAssociations → forEach upsert.
 *
 * Coverage:
 *   - Empty adapter response → no upserts called, returns {created: 0, deleted: 0}
 *   - Records map to upsert calls with correct (userId, externalId, role, isPrimary)
 *   - Returns counts.created equal to records.length
 *   - Provider not registered in either map → throws (orchestrator surfaces this
 *     as a setup error, not a sync failure)
 */

import { describe, expect, it, mock } from "bun:test";
import type { CanonicalAssociation } from "@integrations/canonical/crm/canonical-association";
import type {
	IAuthStrategy,
	ICrmPort,
} from "@integrations/ports/crm.port";
import type { CrmAdapterDomain } from "../../../constants/adapter-domains";
import type { OpportunityContactAssociationSyncPort } from "../../../use-cases/sync-crm-entities.contracts";
import { CrmAssociationPostPass } from "../crm-association-post-pass";

function makeAuth() {
	return {
		resolve: mock(async () => ({ accessToken: "tok" })),
	} as unknown as IAuthStrategy;
}

function makeAdapter(records: CanonicalAssociation[]) {
	const adapter = {
		syncAssociations: mock(async () => ({
			records,
			cursor: {},
			hasMore: false,
		})),
	} as unknown as ICrmPort;
	return adapter;
}

function makeAssociations() {
	const upsert = mock(async () => undefined);
	const port: OpportunityContactAssociationSyncPort = { upsert };
	return { port, upsert };
}

function makeRegistries(provider: CrmAdapterDomain, adapter: ICrmPort) {
	return {
		adapters: new Map<CrmAdapterDomain, ICrmPort>([[provider, adapter]]),
		auth: new Map<CrmAdapterDomain, IAuthStrategy>([[provider, makeAuth()]]),
	};
}

function buildAssociation(
	overrides: Partial<CanonicalAssociation> = {},
): CanonicalAssociation {
	return {
		type: "opportunity_contact",
		externalId: "assoc-1",
		sourceExternalId: "opp-1",
		targetExternalId: "contact-1",
		lastModifiedAt: new Date("2026-04-25T00:00:00Z"),
		metadata: { role: "Champion", isPrimary: true },
		...overrides,
	} as CanonicalAssociation;
}

describe("CrmAssociationPostPass", () => {
	it("returns zero counts when adapter has no records", async () => {
		const adapter = makeAdapter([]);
		const reg = makeRegistries("hubspot-crm", adapter);
		const { port, upsert } = makeAssociations();
		const pass = new CrmAssociationPostPass(reg.adapters, reg.auth, port);

		const result = await pass.execute({
			provider: "hubspot-crm",
			integrationId: "int-1",
			userId: "user-1",
			accountIdMap: new Map(),
			contactIdMap: new Map(),
		});

		expect(result).toEqual({ created: 0, deleted: 0 });
		expect(upsert).not.toHaveBeenCalled();
	});

	it("upserts each record with userId + externalIds + role + isPrimary", async () => {
		const records: CanonicalAssociation[] = [
			buildAssociation({
				externalId: "a-1",
				sourceExternalId: "opp-A",
				targetExternalId: "contact-A",
				metadata: { role: "Decision Maker", isPrimary: false },
			}),
			buildAssociation({
				externalId: "a-2",
				sourceExternalId: "opp-B",
				targetExternalId: "contact-B",
				metadata: { role: null, isPrimary: true },
			}),
		];
		const adapter = makeAdapter(records);
		const reg = makeRegistries("hubspot-crm", adapter);
		const { port, upsert } = makeAssociations();
		const pass = new CrmAssociationPostPass(reg.adapters, reg.auth, port);

		const result = await pass.execute({
			provider: "hubspot-crm",
			integrationId: "int-42",
			userId: "user-7",
			accountIdMap: new Map(),
			contactIdMap: new Map(),
		});

		expect(result.created).toBe(2);
		expect(upsert).toHaveBeenCalledTimes(2);
		expect((upsert as ReturnType<typeof mock>).mock.calls[0][0]).toEqual({
			userId: "user-7",
			opportunityExternalId: "opp-A",
			contactExternalId: "contact-A",
			role: "Decision Maker",
			isPrimary: false,
			externalId: "a-1",
		});
		expect((upsert as ReturnType<typeof mock>).mock.calls[1][0]).toEqual({
			userId: "user-7",
			opportunityExternalId: "opp-B",
			contactExternalId: "contact-B",
			role: null,
			isPrimary: true,
			externalId: "a-2",
		});
	});

	it("normalizes non-string role to null", async () => {
		const records: CanonicalAssociation[] = [
			buildAssociation({
				metadata: { role: 42, isPrimary: false },
			}),
		];
		const adapter = makeAdapter(records);
		const reg = makeRegistries("hubspot-crm", adapter);
		const { port, upsert } = makeAssociations();
		const pass = new CrmAssociationPostPass(reg.adapters, reg.auth, port);

		await pass.execute({
			provider: "hubspot-crm",
			integrationId: "int-1",
			userId: "user-1",
			accountIdMap: new Map(),
			contactIdMap: new Map(),
		});

		const call = (upsert as ReturnType<typeof mock>).mock.calls[0][0] as {
			role: unknown;
		};
		expect(call.role).toBeNull();
	});

	it("throws when provider has no adapter registered", async () => {
		const reg = makeRegistries("hubspot-crm", makeAdapter([]));
		const { port } = makeAssociations();
		const pass = new CrmAssociationPostPass(reg.adapters, reg.auth, port);

		await expect(
			pass.execute({
				provider: "salesforce-crm",
				integrationId: "int-1",
				userId: "user-1",
				accountIdMap: new Map(),
				contactIdMap: new Map(),
			}),
		).rejects.toThrow(/no adapter for provider/);
	});

	it("throws when provider has no auth strategy registered", async () => {
		const adapter = makeAdapter([]);
		const adapters = new Map<CrmAdapterDomain, ICrmPort>([
			["salesforce-crm", adapter],
		]);
		const auth = new Map<CrmAdapterDomain, IAuthStrategy>(); // empty
		const { port } = makeAssociations();
		const pass = new CrmAssociationPostPass(adapters, auth, port);

		await expect(
			pass.execute({
				provider: "salesforce-crm",
				integrationId: "int-1",
				userId: "user-1",
				accountIdMap: new Map(),
				contactIdMap: new Map(),
			}),
		).rejects.toThrow(/no auth strategy for provider/);
	});

	it("calls adapter.syncAssociations with type 'opportunity_contact'", async () => {
		const adapter = makeAdapter([]);
		const reg = makeRegistries("hubspot-crm", adapter);
		const { port } = makeAssociations();
		const pass = new CrmAssociationPostPass(reg.adapters, reg.auth, port);

		await pass.execute({
			provider: "hubspot-crm",
			integrationId: "int-1",
			userId: "user-1",
			accountIdMap: new Map(),
			contactIdMap: new Map(),
		});

		expect(adapter.syncAssociations).toHaveBeenCalledTimes(1);
		const call = (adapter.syncAssociations as ReturnType<typeof mock>).mock
			.calls[0] as [unknown, string, unknown];
		expect(call[1]).toBe("opportunity_contact");
	});
});
