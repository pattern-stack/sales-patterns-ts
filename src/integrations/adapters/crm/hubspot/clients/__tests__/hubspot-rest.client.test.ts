import { describe, expect, it } from "bun:test";
import { HubSpotApiError, HubSpotRestClient } from "../hubspot-rest.client";

type FetchLike = (
	input: string | URL | Request,
	init?: RequestInit,
) => Promise<Response>;

const CREDS = { accessToken: "tok" };

function jsonResponse(body: unknown, status = 200): Response {
	return new Response(JSON.stringify(body), {
		status,
		headers: { "content-type": "application/json" },
	});
}

function recordFetch(responses: Response[]): {
	fetch: FetchLike;
	calls: Array<{ url: string; init?: RequestInit }>;
} {
	const calls: Array<{ url: string; init?: RequestInit }> = [];
	let i = 0;
	const fetchImpl: FetchLike = async (input, init) => {
		calls.push({ url: String(input), init });
		const res = responses[i++];
		if (!res) throw new Error("no response queued");
		return res;
	};
	return { fetch: fetchImpl, calls };
}

describe("HubSpotRestClient — sync-read methods", () => {
	describe("syncDeals", () => {
		it("posts to /deals/search with ASC modstamp sort + since filter as epoch millis", async () => {
			const { fetch: fetchImpl, calls } = recordFetch([
				jsonResponse({ total: 1, results: [{ id: "123", properties: {} }] }),
			]);
			const client = new HubSpotRestClient({
				credentials: CREDS,
				fetch: fetchImpl,
			});

			const since = new Date("2026-04-01T00:00:00Z");
			const result = await client.syncDeals(since, undefined, 50, [
				"dealname",
				"amount",
			]);

			expect(result.results).toHaveLength(1);
			expect(calls[0].url).toBe(
				"https://api.hubapi.com/crm/v3/objects/deals/search",
			);
			expect(calls[0].init?.method).toBe("POST");
			const body = JSON.parse(String(calls[0].init?.body));
			expect(body.limit).toBe(50);
			expect(body.sorts).toEqual([
				{ propertyName: "hs_lastmodifieddate", direction: "ASCENDING" },
			]);
			expect(body.filterGroups[0].filters[0]).toEqual({
				propertyName: "hs_lastmodifieddate",
				operator: "GTE",
				value: String(since.getTime()),
			});
			expect(body.properties).toEqual(["dealname", "amount"]);
		});

		it("omits filterGroups when since is null (full backfill)", async () => {
			const { fetch: fetchImpl, calls } = recordFetch([
				jsonResponse({ total: 0, results: [] }),
			]);
			const client = new HubSpotRestClient({
				credentials: CREDS,
				fetch: fetchImpl,
			});
			await client.syncDeals(null);
			const body = JSON.parse(String(calls[0].init?.body));
			expect(body.filterGroups).toBeUndefined();
			expect(body.sorts).toBeDefined();
		});

		it("forwards cursor via `after`", async () => {
			const { fetch: fetchImpl, calls } = recordFetch([
				jsonResponse({ total: 0, results: [] }),
			]);
			const client = new HubSpotRestClient({
				credentials: CREDS,
				fetch: fetchImpl,
			});
			await client.syncDeals(null, "cursor-abc", 100);
			const body = JSON.parse(String(calls[0].init?.body));
			expect(body.after).toBe("cursor-abc");
		});

		it("defaults limit to 100 when unspecified", async () => {
			const { fetch: fetchImpl, calls } = recordFetch([
				jsonResponse({ total: 0, results: [] }),
			]);
			const client = new HubSpotRestClient({
				credentials: CREDS,
				fetch: fetchImpl,
			});
			await client.syncDeals(null);
			const body = JSON.parse(String(calls[0].init?.body));
			expect(body.limit).toBe(100);
		});

		it("omits properties when none given", async () => {
			const { fetch: fetchImpl, calls } = recordFetch([
				jsonResponse({ total: 0, results: [] }),
			]);
			const client = new HubSpotRestClient({
				credentials: CREDS,
				fetch: fetchImpl,
			});
			await client.syncDeals(null);
			const body = JSON.parse(String(calls[0].init?.body));
			expect(body.properties).toBeUndefined();
		});

		it("passes Authorization bearer token", async () => {
			const { fetch: fetchImpl, calls } = recordFetch([
				jsonResponse({ total: 0, results: [] }),
			]);
			const client = new HubSpotRestClient({
				credentials: CREDS,
				fetch: fetchImpl,
			});
			await client.syncDeals(null);
			const headers = calls[0].init?.headers as Record<string, string>;
			expect(headers.Authorization).toBe("Bearer tok");
		});
	});

	describe("syncCompanies / syncContacts", () => {
		it("syncCompanies hits /companies/search", async () => {
			const { fetch: fetchImpl, calls } = recordFetch([
				jsonResponse({ total: 0, results: [] }),
			]);
			const client = new HubSpotRestClient({
				credentials: CREDS,
				fetch: fetchImpl,
			});
			await client.syncCompanies(null);
			expect(calls[0].url).toBe(
				"https://api.hubapi.com/crm/v3/objects/companies/search",
			);
		});

		it("syncContacts hits /contacts/search", async () => {
			const { fetch: fetchImpl, calls } = recordFetch([
				jsonResponse({ total: 0, results: [] }),
			]);
			const client = new HubSpotRestClient({
				credentials: CREDS,
				fetch: fetchImpl,
			});
			await client.syncContacts(null);
			expect(calls[0].url).toBe(
				"https://api.hubapi.com/crm/v3/objects/contacts/search",
			);
		});
	});

	describe("get{Deal,Company,Contact}", () => {
		it("getDeal without properties GETs /deals/{id} with no query string", async () => {
			const { fetch: fetchImpl, calls } = recordFetch([
				jsonResponse({ id: "99", properties: {} }),
			]);
			const client = new HubSpotRestClient({
				credentials: CREDS,
				fetch: fetchImpl,
			});
			await client.getDeal("99");
			expect(calls[0].url).toBe(
				"https://api.hubapi.com/crm/v3/objects/deals/99",
			);
			expect(calls[0].init?.method).toBe("GET");
		});

		it("getDeal with properties encodes them into query string", async () => {
			const { fetch: fetchImpl, calls } = recordFetch([
				jsonResponse({ id: "99", properties: {} }),
			]);
			const client = new HubSpotRestClient({
				credentials: CREDS,
				fetch: fetchImpl,
			});
			await client.getDeal("99", ["dealname", "amount"]);
			expect(calls[0].url).toBe(
				"https://api.hubapi.com/crm/v3/objects/deals/99?properties=dealname%2Camount",
			);
		});

		it("getCompany url-encodes the id", async () => {
			const { fetch: fetchImpl, calls } = recordFetch([
				jsonResponse({ id: "weird id", properties: {} }),
			]);
			const client = new HubSpotRestClient({
				credentials: CREDS,
				fetch: fetchImpl,
			});
			await client.getCompany("weird id");
			expect(calls[0].url).toBe(
				"https://api.hubapi.com/crm/v3/objects/companies/weird%20id",
			);
		});

		it("getContact forwards properties list", async () => {
			const { fetch: fetchImpl, calls } = recordFetch([
				jsonResponse({ id: "42", properties: {} }),
			]);
			const client = new HubSpotRestClient({
				credentials: CREDS,
				fetch: fetchImpl,
			});
			await client.getContact("42", ["email"]);
			expect(calls[0].url).toBe(
				"https://api.hubapi.com/crm/v3/objects/contacts/42?properties=email",
			);
		});
	});

	describe("listAssociations", () => {
		it("GETs /crm/v4 associations endpoint with limit default 500", async () => {
			const { fetch: fetchImpl, calls } = recordFetch([
				jsonResponse({ results: [] }),
			]);
			const client = new HubSpotRestClient({
				credentials: CREDS,
				fetch: fetchImpl,
			});
			await client.listAssociations("deal", "123", "contact");
			expect(calls[0].url).toBe(
				"https://api.hubapi.com/crm/v4/objects/deal/123/associations/contact?limit=500",
			);
			expect(calls[0].init?.method).toBe("GET");
		});

		it("forwards after cursor + custom limit", async () => {
			const { fetch: fetchImpl, calls } = recordFetch([
				jsonResponse({ results: [] }),
			]);
			const client = new HubSpotRestClient({
				credentials: CREDS,
				fetch: fetchImpl,
			});
			await client.listAssociations(
				"deal",
				"123",
				"company",
				"next-cursor",
				100,
			);
			expect(calls[0].url).toBe(
				"https://api.hubapi.com/crm/v4/objects/deal/123/associations/company?limit=100&after=next-cursor",
			);
		});

		it("returns typed association page", async () => {
			const { fetch: fetchImpl } = recordFetch([
				jsonResponse({
					results: [
						{
							toObjectId: "88",
							associationTypes: [
								{ category: "HUBSPOT_DEFINED", typeId: 3, label: null },
							],
						},
					],
					paging: { next: { after: "more" } },
				}),
			]);
			const client = new HubSpotRestClient({
				credentials: CREDS,
				fetch: fetchImpl,
			});
			const page = await client.listAssociations("deal", "123", "contact");
			expect(page.results).toHaveLength(1);
			expect(page.results[0].toObjectId).toBe("88");
			expect(page.results[0].associationTypes[0].typeId).toBe(3);
			expect(page.paging?.next?.after).toBe("more");
		});
	});

	describe("error surface", () => {
		it("throws HubSpotApiError(401) on expired token (adapter converts upstream)", async () => {
			const fetchImpl: FetchLike = async () =>
				new Response(JSON.stringify({ message: "expired" }), { status: 401 });
			const client = new HubSpotRestClient({
				credentials: CREDS,
				fetch: fetchImpl,
			});
			let caught: unknown;
			try {
				await client.syncDeals(null);
			} catch (e) {
				caught = e;
			}
			expect(caught).toBeInstanceOf(HubSpotApiError);
			expect((caught as HubSpotApiError).status).toBe(401);
		});

		it("throws HubSpotApiError(429) on rate limit (caller handles backoff)", async () => {
			const fetchImpl: FetchLike = async () =>
				new Response(JSON.stringify({ message: "rate limited" }), {
					status: 429,
				});
			const client = new HubSpotRestClient({
				credentials: CREDS,
				fetch: fetchImpl,
			});
			await expect(client.syncDeals(null)).rejects.toBeInstanceOf(
				HubSpotApiError,
			);
		});
	});
});
