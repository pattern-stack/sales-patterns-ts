import { describe, expect, it } from "bun:test";
import {
	HubSpotRateLimitError,
	HubSpotSessionExpiredError,
} from "@integrations/adapters/crm";
import type { CrmCredentials, IAuthStrategy } from "@integrations/ports/crm.port";
import { HubSpotCrmAdapter } from "../hubspot-crm.adapter";

type FetchLike = (
	input: string | URL | Request,
	init?: RequestInit,
) => Promise<Response>;

const CREDS: CrmCredentials = { accessToken: "tok" };
const AUTH: IAuthStrategy = { resolve: async () => CREDS };

function jsonResponse(body: unknown, status = 200): Response {
	return new Response(JSON.stringify(body), {
		status,
		headers: { "content-type": "application/json" },
	});
}

function routedFetch(
	handlers: Array<{
		matcher: (url: string, init?: RequestInit) => boolean;
		response: Response;
	}>,
): FetchLike {
	return async (input, init) => {
		const url = String(input);
		for (const h of handlers) {
			if (h.matcher(url, init)) return h.response;
		}
		throw new Error(`no matching handler for ${init?.method ?? "GET"} ${url}`);
	};
}

function matchPath(path: string) {
	return (url: string) => url.includes(path);
}

describe("HubSpotCrmAdapter", () => {
	describe("sync(opportunity)", () => {
		it("returns canonical opportunities with advanced cursor and stamps pipelineExternalId", async () => {
			const fetchImpl = routedFetch([
				// listPipelines for stage lookup (cache miss)
				{
					matcher: matchPath("/crm/v3/pipelines/deals"),
					response: jsonResponse({
						results: [
							{
								id: "default",
								label: "Sales Pipeline",
								displayOrder: 0,
								stages: [
									{
										id: "qualifiedtobuy",
										label: "Qualified",
										displayOrder: 1,
										metadata: { probability: "0.4" },
									},
									{
										id: "closedwon",
										label: "Won",
										displayOrder: 6,
										metadata: { isClosed: "true", probability: "1.0" },
									},
								],
							},
						],
					}),
				},
				// deals/search page
				{
					matcher: matchPath("/crm/v3/objects/deals/search"),
					response: jsonResponse({
						total: 2,
						results: [
							{
								id: "d1",
								properties: {
									dealname: "Deal A",
									dealstage: "qualifiedtobuy",
									pipeline: "default",
									amount: "100",
									closedate: "2026-07-01T00:00:00Z",
									hs_lastmodifieddate: "2026-04-18T10:00:00Z",
								},
							},
							{
								id: "d2",
								properties: {
									dealname: "Deal B",
									dealstage: "closedwon",
									pipeline: "default",
									hs_lastmodifieddate: "2026-04-18T11:00:00Z",
								},
							},
						],
						paging: { next: { after: "cur1" } },
					}),
				},
			]);
			const adapter = new HubSpotCrmAdapter({
				authStrategy: AUTH,
				fetch: fetchImpl,
			});

			const result = await adapter.sync(CREDS, "opportunity", {});
			expect(result.records).toHaveLength(2);
			expect(result.records[0]?.name).toBe("Deal A");
			expect(result.records[0]?.pipelineExternalId).toBe("default");
			expect(result.records[1]?.isClosed).toBe(true);
			expect(result.records[1]?.isWon).toBe(true);
			expect(result.cursor.opportunity).toBe("2026-04-18T11:00:00.000Z");
			expect(result.hasMore).toBe(true);
		});

		it("applies since-cursor to the Search API filter", async () => {
			const sentBodies: string[] = [];
			const fetchImpl: FetchLike = async (input, init) => {
				const url = String(input);
				if (url.includes("/crm/v3/pipelines/deals")) {
					return jsonResponse({ results: [] });
				}
				if (url.includes("/crm/v3/objects/deals/search")) {
					sentBodies.push(String(init?.body));
					return jsonResponse({ total: 0, results: [] });
				}
				throw new Error(`unmatched ${url}`);
			};
			const adapter = new HubSpotCrmAdapter({
				authStrategy: AUTH,
				fetch: fetchImpl,
			});
			await adapter.sync(CREDS, "opportunity", {
				opportunity: "2026-04-01T00:00:00.000Z",
			});
			const body = JSON.parse(sentBodies[0]);
			const filter = body.filterGroups[0].filters[0];
			expect(filter.propertyName).toBe("hs_lastmodifieddate");
			expect(filter.operator).toBe("GTE");
			// epoch millis for 2026-04-01T00:00:00.000Z
			expect(filter.value).toBe(
				String(new Date("2026-04-01T00:00:00.000Z").getTime()),
			);
		});

		it("forwards pageSize via Search API limit", async () => {
			const seenBodies: string[] = [];
			const fetchImpl: FetchLike = async (input, init) => {
				const url = String(input);
				if (url.includes("/pipelines/")) return jsonResponse({ results: [] });
				seenBodies.push(String(init?.body));
				return jsonResponse({ total: 0, results: [] });
			};
			const adapter = new HubSpotCrmAdapter({
				authStrategy: AUTH,
				fetch: fetchImpl,
			});
			await adapter.sync(CREDS, "opportunity", {}, { pageSize: 25 });
			const body = JSON.parse(seenBodies[0]);
			expect(body.limit).toBe(25);
		});
	});

	describe("sync(account) + sync(contact)", () => {
		it("account sync hits /companies/search and skips pipeline lookup", async () => {
			let pipelineCalled = false;
			const fetchImpl: FetchLike = async (input) => {
				const url = String(input);
				if (url.includes("/pipelines/")) {
					pipelineCalled = true;
					return jsonResponse({ results: [] });
				}
				if (url.includes("/crm/v3/objects/companies/search")) {
					return jsonResponse({
						results: [
							{
								id: "c1",
								properties: {
									name: "Meridian",
									domain: "meridian.example",
									hs_lastmodifieddate: "2026-04-10T00:00:00Z",
								},
							},
						],
					});
				}
				throw new Error(`unmatched ${url}`);
			};
			const adapter = new HubSpotCrmAdapter({
				authStrategy: AUTH,
				fetch: fetchImpl,
			});
			const result = await adapter.sync(CREDS, "account", {});
			expect(pipelineCalled).toBe(false);
			expect(result.records[0]?.name).toBe("Meridian");
			expect(result.records[0]?.website).toBe("https://meridian.example");
		});

		it("contact sync returns canonical contacts", async () => {
			const fetchImpl: FetchLike = async (input) => {
				if (String(input).includes("/crm/v3/objects/contacts/search")) {
					return jsonResponse({
						results: [
							{
								id: "ct1",
								properties: {
									firstname: "Jane",
									lastname: "Doe",
									email: "jane@example.com",
									hs_lastmodifieddate: "2026-04-01T00:00:00Z",
								},
							},
						],
					});
				}
				throw new Error("unexpected");
			};
			const adapter = new HubSpotCrmAdapter({
				authStrategy: AUTH,
				fetch: fetchImpl,
			});
			const result = await adapter.sync(CREDS, "contact", {});
			expect(result.records[0]?.firstName).toBe("Jane");
			expect(result.records[0]?.email).toBe("jane@example.com");
		});
	});

	describe("get", () => {
		it("get(opportunity) single-record + uses stage lookup for flags", async () => {
			const fetchImpl: FetchLike = async (input) => {
				const url = String(input);
				if (url.includes("/pipelines/deals")) {
					return jsonResponse({
						results: [
							{
								id: "default",
								label: "Sales",
								displayOrder: 0,
								stages: [
									{
										id: "closedlost",
										label: "Lost",
										displayOrder: 7,
										metadata: { isClosed: "true", probability: "0.0" },
									},
								],
							},
						],
					});
				}
				if (url.includes("/crm/v3/objects/deals/d1")) {
					return jsonResponse({
						id: "d1",
						properties: {
							dealname: "Lost Deal",
							dealstage: "closedlost",
							pipeline: "default",
							hs_lastmodifieddate: "2026-04-01T00:00:00Z",
						},
					});
				}
				throw new Error(`unmatched ${url}`);
			};
			const adapter = new HubSpotCrmAdapter({
				authStrategy: AUTH,
				fetch: fetchImpl,
			});
			const rec = await adapter.get(CREDS, "opportunity", "d1");
			expect(rec?.isClosed).toBe(true);
			expect(rec?.isWon).toBe(false);
		});

		it("get(account) projects properties list into the URL", async () => {
			let seenUrl = "";
			const fetchImpl: FetchLike = async (input) => {
				seenUrl = String(input);
				return jsonResponse({
					id: "c1",
					properties: {
						name: "X",
						hs_lastmodifieddate: "2026-04-01T00:00:00Z",
					},
				});
			};
			const adapter = new HubSpotCrmAdapter({
				authStrategy: AUTH,
				fetch: fetchImpl,
			});
			await adapter.get(CREDS, "account", "c1");
			expect(seenUrl).toContain("properties=");
			expect(seenUrl).toContain("name");
		});
	});

	describe("backfill", () => {
		it("by externalIds issues one get per id", async () => {
			const calls: string[] = [];
			const fetchImpl: FetchLike = async (input) => {
				const url = String(input);
				calls.push(url);
				if (url.includes("/pipelines/deals"))
					return jsonResponse({ results: [] });
				return jsonResponse({
					id: url.split("/").pop() ?? "?",
					properties: {
						dealname: "X",
						pipeline: "default",
						hs_lastmodifieddate: "2026-04-01T00:00:00Z",
					},
				});
			};
			const adapter = new HubSpotCrmAdapter({
				authStrategy: AUTH,
				fetch: fetchImpl,
			});
			const result = await adapter.backfill(CREDS, "opportunity", {
				externalIds: ["d1", "d2", "d3"],
			});
			expect(result.records).toHaveLength(3);
			expect(
				calls.filter((u) => u.includes("/crm/v3/objects/deals/d")),
			).toHaveLength(3);
		});

		it("by modifiedSince uses search endpoint", async () => {
			let searchCalled = false;
			const fetchImpl: FetchLike = async (input) => {
				const url = String(input);
				if (url.includes("/pipelines/")) return jsonResponse({ results: [] });
				if (url.includes("/search")) {
					searchCalled = true;
					return jsonResponse({ total: 0, results: [] });
				}
				throw new Error(`unmatched ${url}`);
			};
			const adapter = new HubSpotCrmAdapter({
				authStrategy: AUTH,
				fetch: fetchImpl,
			});
			await adapter.backfill(CREDS, "opportunity", {
				modifiedSince: new Date("2026-01-01T00:00:00Z"),
			});
			expect(searchCalled).toBe(true);
		});
	});

	describe("syncAssociations(opportunity_contact)", () => {
		it("walks deals + their contact associations, emits junctions", async () => {
			const fetchImpl: FetchLike = async (input) => {
				const url = String(input);
				if (url.includes("/crm/v3/objects/deals/search")) {
					return jsonResponse({
						total: 2,
						results: [
							{
								id: "d1",
								properties: { hs_lastmodifieddate: "2026-04-18T10:00:00Z" },
							},
							{
								id: "d2",
								properties: { hs_lastmodifieddate: "2026-04-18T11:00:00Z" },
							},
						],
					});
				}
				if (url.includes("/crm/v4/objects/deal/d1/associations/contact")) {
					return jsonResponse({
						results: [
							{
								toObjectId: "ct1",
								associationTypes: [
									{ category: "HUBSPOT_DEFINED", typeId: 3, label: null },
								],
							},
						],
					});
				}
				if (url.includes("/crm/v4/objects/deal/d2/associations/contact")) {
					return jsonResponse({
						results: [
							{
								toObjectId: "ct2",
								associationTypes: [
									{ category: "USER_DEFINED", typeId: 79, label: "champion" },
								],
							},
						],
					});
				}
				throw new Error(`unmatched ${url}`);
			};
			const adapter = new HubSpotCrmAdapter({
				authStrategy: AUTH,
				fetch: fetchImpl,
			});
			const result = await adapter.syncAssociations(
				CREDS,
				"opportunity_contact",
				{},
			);
			expect(result.records).toHaveLength(2);
			expect(result.records[0].sourceExternalId).toBe("d1");
			expect(result.records[1].metadata.role).toBe("champion");
			expect(result.cursor.opportunity_contact).toBe("2026-04-18T11:00:00Z");
		});

		it("throws on unsupported association types", async () => {
			const adapter = new HubSpotCrmAdapter({
				authStrategy: AUTH,
				fetch: async () => jsonResponse({}),
			});
			await expect(
				// @ts-expect-error — testing unsupported type
				adapter.syncAssociations(CREDS, "not_a_real_assoc", {}),
			).rejects.toThrow(/Unsupported association type/);
		});
	});

	describe("error wrapping", () => {
		it("converts 401 into HubSpotSessionExpiredError", async () => {
			const fetchImpl: FetchLike = async () =>
				new Response(JSON.stringify({ message: "expired" }), { status: 401 });
			const adapter = new HubSpotCrmAdapter({
				authStrategy: AUTH,
				fetch: fetchImpl,
			});
			await expect(adapter.sync(CREDS, "account", {})).rejects.toBeInstanceOf(
				HubSpotSessionExpiredError,
			);
		});

		it("converts 429 into HubSpotRateLimitError", async () => {
			const fetchImpl: FetchLike = async () =>
				new Response(JSON.stringify({ retryAfter: 10 }), { status: 429 });
			const adapter = new HubSpotCrmAdapter({
				authStrategy: AUTH,
				fetch: fetchImpl,
			});
			let caught: unknown;
			try {
				await adapter.sync(CREDS, "account", {});
			} catch (e) {
				caught = e;
			}
			expect(caught).toBeInstanceOf(HubSpotRateLimitError);
			expect((caught as HubSpotRateLimitError).retryAfter).toBe(10);
		});
	});

	describe("outbound writes", () => {
		it("create(opportunity) POSTs to /objects/deals with coerced properties", async () => {
			const calls: Array<{ url: string; init?: RequestInit }> = [];
			const adapter = new HubSpotCrmAdapter({
				authStrategy: AUTH,
				fetch: async (input, init) => {
					calls.push({ url: String(input), init });
					return jsonResponse({ id: "deal-123", properties: {} });
				},
			});

			const result = await adapter.create(CREDS, "opportunity", {
				dealname: "New Deal",
				amount: 5000,
				is_priority: true,
				closedate: new Date("2026-06-01T00:00:00Z"),
				empty_field: null,
			});

			expect(result).toEqual({ externalId: "deal-123" });
			expect(calls).toHaveLength(1);
			expect(calls[0].url).toContain("/crm/v3/objects/deals");
			expect(calls[0].init?.method).toBe("POST");
			const body = JSON.parse(String(calls[0].init?.body)) as {
				properties: Record<string, string | number>;
			};
			expect(body.properties.dealname).toBe("New Deal");
			expect(body.properties.amount).toBe(5000);
			expect(body.properties.is_priority).toBe("true");
			expect(body.properties.closedate).toBe("2026-06-01T00:00:00.000Z");
			expect(body.properties.empty_field).toBe("");
		});

		it("create(account) POSTs to /objects/companies", async () => {
			let capturedUrl = "";
			const adapter = new HubSpotCrmAdapter({
				authStrategy: AUTH,
				fetch: async (input) => {
					capturedUrl = String(input);
					return jsonResponse({ id: "co-42", properties: {} });
				},
			});
			const result = await adapter.create(CREDS, "account", { name: "Acme" });
			expect(result).toEqual({ externalId: "co-42" });
			expect(capturedUrl).toContain("/crm/v3/objects/companies");
		});

		it("create(contact) POSTs to /objects/contacts", async () => {
			let capturedUrl = "";
			const adapter = new HubSpotCrmAdapter({
				authStrategy: AUTH,
				fetch: async (input) => {
					capturedUrl = String(input);
					return jsonResponse({ id: "ct-7", properties: {} });
				},
			});
			const result = await adapter.create(CREDS, "contact", { email: "a@b.co" });
			expect(result).toEqual({ externalId: "ct-7" });
			expect(capturedUrl).toContain("/crm/v3/objects/contacts");
		});

		it("update(opportunity) PATCHes /objects/deals/{id}", async () => {
			const calls: Array<{ url: string; init?: RequestInit }> = [];
			const adapter = new HubSpotCrmAdapter({
				authStrategy: AUTH,
				fetch: async (input, init) => {
					calls.push({ url: String(input), init });
					return jsonResponse({ id: "deal-9" });
				},
			});
			await adapter.update(CREDS, "opportunity", "deal-9", { amount: 99 });
			expect(calls[0].url).toContain("/crm/v3/objects/deals/deal-9");
			expect(calls[0].init?.method).toBe("PATCH");
			const body = JSON.parse(String(calls[0].init?.body)) as {
				properties: Record<string, unknown>;
			};
			expect(body.properties).toEqual({ amount: 99 });
		});

		it("updateMany posts one batch for <=100 records", async () => {
			const calls: Array<{ url: string; body: unknown }> = [];
			const adapter = new HubSpotCrmAdapter({
				authStrategy: AUTH,
				fetch: async (input, init) => {
					calls.push({
						url: String(input),
						body: JSON.parse(String(init?.body)),
					});
					return jsonResponse({});
				},
			});
			const records = Array.from({ length: 50 }, (_, i) => ({
				externalId: `deal-${i}`,
				fields: { amount: i * 100 },
			}));
			await adapter.updateMany(CREDS, "opportunity", records);
			expect(calls).toHaveLength(1);
			expect(calls[0].url).toContain("/crm/v3/objects/deals/batch/update");
			const body = calls[0].body as { inputs: Array<{ id: string }> };
			expect(body.inputs).toHaveLength(50);
			expect(body.inputs[0].id).toBe("deal-0");
		});

		it("updateMany chunks beyond 100 records", async () => {
			const calls: Array<{ count: number }> = [];
			const adapter = new HubSpotCrmAdapter({
				authStrategy: AUTH,
				fetch: async (_input, init) => {
					const body = JSON.parse(String(init?.body)) as {
						inputs: unknown[];
					};
					calls.push({ count: body.inputs.length });
					return jsonResponse({});
				},
			});
			const records = Array.from({ length: 250 }, (_, i) => ({
				externalId: `d-${i}`,
				fields: { amount: i },
			}));
			await adapter.updateMany(CREDS, "opportunity", records);
			expect(calls.map((c) => c.count)).toEqual([100, 100, 50]);
		});

		it("updateMany is a no-op on empty records", async () => {
			let called = false;
			const adapter = new HubSpotCrmAdapter({
				authStrategy: AUTH,
				fetch: async () => {
					called = true;
					return jsonResponse({});
				},
			});
			await adapter.updateMany(CREDS, "opportunity", []);
			expect(called).toBe(false);
		});
	});

	// ── describe methods (HS-5) ─────────────────────────────────────

	describe("describeEntity", () => {
		it("maps HubSpot properties to CrmFieldDescriptors for deals", async () => {
			const adapter = new HubSpotCrmAdapter({
				authStrategy: AUTH,
				fetch: routedFetch([
					{
						matcher: matchPath("/crm/v3/properties/deals"),
						response: jsonResponse({
							results: [
								{
									name: "dealname",
									label: "Deal Name",
									type: "string",
									fieldType: "text",
									groupName: "dealinformation",
								},
								{
									name: "amount",
									label: "Amount",
									type: "number",
									fieldType: "number",
									groupName: "dealinformation",
								},
								{
									name: "meridian_custom_arr",
									label: "Meridian ARR",
									type: "number",
									fieldType: "number",
									groupName: "custom",
								},
							],
						}),
					},
				]),
			});
			const fields = await adapter.describeEntity(CREDS, "opportunity");
			expect(fields).toHaveLength(3);
			expect(fields[0].key).toBe("dealname");
			expect(fields[0].label).toBe("Deal Name");
			expect(fields[0].type).toBe("string");
			expect(fields[2].key).toBe("meridian_custom_arr");
			expect(fields[2].isCustom).toBe(true);
		});

		it("routes account to /companies", async () => {
			const adapter = new HubSpotCrmAdapter({
				authStrategy: AUTH,
				fetch: routedFetch([
					{
						matcher: matchPath("/crm/v3/properties/companies"),
						response: jsonResponse({ results: [] }),
					},
				]),
			});
			const fields = await adapter.describeEntity(CREDS, "account");
			expect(fields).toEqual([]);
		});

		it("routes contact to /contacts", async () => {
			const adapter = new HubSpotCrmAdapter({
				authStrategy: AUTH,
				fetch: routedFetch([
					{
						matcher: matchPath("/crm/v3/properties/contacts"),
						response: jsonResponse({ results: [] }),
					},
				]),
			});
			const fields = await adapter.describeEntity(CREDS, "contact");
			expect(fields).toEqual([]);
		});
	});

	describe("describeStages", () => {
		const PIPELINES_RESPONSE = {
			results: [
				{
					id: "default",
					label: "Sales Pipeline",
					displayOrder: 0,
					stages: [
						{
							id: "qualifiedtobuy",
							label: "Qualified to Buy",
							displayOrder: 1,
							metadata: { probability: "0.4" },
						},
						{
							id: "presentationscheduled",
							label: "Presentation Scheduled",
							displayOrder: 2,
							metadata: { probability: "0.6" },
						},
						{
							id: "closedwon",
							label: "Closed Won",
							displayOrder: 5,
							metadata: { isClosed: "true", probability: "1.0" },
						},
						{
							id: "closedlost",
							label: "Closed Lost",
							displayOrder: 6,
							metadata: { isClosed: "true", probability: "0.0" },
						},
					],
				},
				{
					id: "pipeline-2",
					label: "Enterprise Pipeline",
					displayOrder: 1,
					stages: [
						{
							id: "ep-qualify",
							label: "Qualifying",
							displayOrder: 1,
							metadata: { probability: "0.2" },
						},
					],
				},
			],
		};

		it("returns all stages across all pipelines when no filter", async () => {
			const adapter = new HubSpotCrmAdapter({
				authStrategy: AUTH,
				fetch: routedFetch([
					{
						matcher: matchPath("/crm/v3/pipelines/deals"),
						response: jsonResponse(PIPELINES_RESPONSE),
					},
				]),
			});
			const stages = await adapter.describeStages(CREDS);
			expect(stages).toHaveLength(5);
		});

		it("stamps real pipelineExternalId on every stage", async () => {
			const adapter = new HubSpotCrmAdapter({
				authStrategy: AUTH,
				fetch: routedFetch([
					{
						matcher: matchPath("/crm/v3/pipelines/deals"),
						response: jsonResponse(PIPELINES_RESPONSE),
					},
				]),
			});
			const stages = await adapter.describeStages(CREDS);
			const defaultStages = stages.filter(
				(s) => s.pipelineExternalId === "default",
			);
			const pipe2Stages = stages.filter(
				(s) => s.pipelineExternalId === "pipeline-2",
			);
			expect(defaultStages).toHaveLength(4);
			expect(pipe2Stages).toHaveLength(1);
		});

		it("filters by pipelineExternalId when provided", async () => {
			const adapter = new HubSpotCrmAdapter({
				authStrategy: AUTH,
				fetch: routedFetch([
					{
						matcher: matchPath("/crm/v3/pipelines/deals"),
						response: jsonResponse(PIPELINES_RESPONSE),
					},
				]),
			});
			const stages = await adapter.describeStages(CREDS, "pipeline-2");
			expect(stages).toHaveLength(1);
			expect(stages[0].externalId).toBe("ep-qualify");
		});

		it("derives ClosedWon from isClosed=true + probability>=1", async () => {
			const adapter = new HubSpotCrmAdapter({
				authStrategy: AUTH,
				fetch: routedFetch([
					{
						matcher: matchPath("/crm/v3/pipelines/deals"),
						response: jsonResponse(PIPELINES_RESPONSE),
					},
				]),
			});
			const stages = await adapter.describeStages(CREDS, "default");
			const won = stages.find((s) => s.externalId === "closedwon");
			const lost = stages.find((s) => s.externalId === "closedlost");
			expect(won?.isClosed).toBe(true);
			expect(won?.isWon).toBe(true);
			expect(won?.canonicalState).toBe("closed_won");
			expect(lost?.isClosed).toBe(true);
			expect(lost?.isWon).toBe(false);
			expect(lost?.canonicalState).toBe("closed_lost");
		});

		it("derives Qualifying from stage label matching qualify/prospect pattern", async () => {
			const pipelinesWithQualify = {
				results: [
					{
						id: "default",
						label: "Sales Pipeline",
						displayOrder: 0,
						stages: [
							{
								id: "qualify-stage",
								label: "Qualify",
								displayOrder: 1,
								metadata: { probability: "0.2" },
							},
							{
								id: "prospect-stage",
								label: "Prospect",
								displayOrder: 2,
								metadata: { probability: "0.1" },
							},
						],
					},
				],
			};
			const adapter = new HubSpotCrmAdapter({
				authStrategy: AUTH,
				fetch: routedFetch([
					{
						matcher: matchPath("/crm/v3/pipelines/deals"),
						response: jsonResponse(pipelinesWithQualify),
					},
				]),
			});
			const stages = await adapter.describeStages(CREDS, "default");
			const qualify = stages.find((s) => s.externalId === "qualify-stage");
			const prospect = stages.find((s) => s.externalId === "prospect-stage");
			expect(qualify?.canonicalState).toBe("qualifying");
			expect(prospect?.canonicalState).toBe("qualifying");
		});
	});

	describe("describePipelines", () => {
		it("returns CanonicalPipeline with real externalId", async () => {
			const adapter = new HubSpotCrmAdapter({
				authStrategy: AUTH,
				fetch: routedFetch([
					{
						matcher: matchPath("/crm/v3/pipelines/deals"),
						response: jsonResponse({
							results: [
								{
									id: "abc123",
									label: "My Pipeline",
									displayOrder: 0,
									stages: [],
								},
							],
						}),
					},
				]),
			});
			const pipelines = await adapter.describePipelines(CREDS);
			expect(pipelines).toHaveLength(1);
			expect(pipelines[0].externalId).toBe("abc123");
			expect(pipelines[0].name).toBe("My Pipeline");
		});

		it("sets isDefault=true for the first pipeline (displayOrder 0)", async () => {
			const adapter = new HubSpotCrmAdapter({
				authStrategy: AUTH,
				fetch: routedFetch([
					{
						matcher: matchPath("/crm/v3/pipelines/deals"),
						response: jsonResponse({
							results: [
								{ id: "first", label: "First", displayOrder: 0, stages: [] },
								{ id: "second", label: "Second", displayOrder: 1, stages: [] },
							],
						}),
					},
				]),
			});
			const pipelines = await adapter.describePipelines(CREDS);
			expect(pipelines[0].isDefault).toBe(true);
			expect(pipelines[1].isDefault).toBe(false);
		});

		it("sets isDefault=true for pipeline with id 'default'", async () => {
			const adapter = new HubSpotCrmAdapter({
				authStrategy: AUTH,
				fetch: routedFetch([
					{
						matcher: matchPath("/crm/v3/pipelines/deals"),
						response: jsonResponse({
							results: [
								{
									id: "default",
									label: "Sales Pipeline",
									displayOrder: 0,
									stages: [],
								},
							],
						}),
					},
				]),
			});
			const pipelines = await adapter.describePipelines(CREDS);
			expect(pipelines[0].isDefault).toBe(true);
		});
	});

	describe("describeRecordTypes", () => {
		it("returns empty array without making any HTTP call", async () => {
			const fetchImpl: FetchLike = async () => {
				throw new Error("should not be called");
			};
			const adapter = new HubSpotCrmAdapter({
				authStrategy: AUTH,
				fetch: fetchImpl,
			});
			const types = await adapter.describeRecordTypes(CREDS, "opportunity");
			expect(types).toEqual([]);
		});

		it("returns empty array for all entity types", async () => {
			const fetchImpl: FetchLike = async () => {
				throw new Error("should not be called");
			};
			const adapter = new HubSpotCrmAdapter({
				authStrategy: AUTH,
				fetch: fetchImpl,
			});
			expect(await adapter.describeRecordTypes(CREDS, "account")).toEqual([]);
			expect(await adapter.describeRecordTypes(CREDS, "contact")).toEqual([]);
		});
	});

	describe("describePicklists", () => {
		const PROPS_WITH_ENUMERATIONS = {
			results: [
				{
					name: "deal_category",
					label: "Deal Category",
					type: "enumeration",
					fieldType: "select",
					groupName: "custom",
					options: [
						{ label: "Sales", value: "sales", displayOrder: 0, hidden: false },
						{
							label: "Renewals",
							value: "renewals",
							displayOrder: 1,
							hidden: false,
						},
						{ label: "Legacy", value: "legacy", displayOrder: 2, hidden: true },
					],
				},
				{
					name: "dealname",
					label: "Deal Name",
					type: "string",
					fieldType: "text",
					groupName: "dealinformation",
				},
			],
		};

		it("rolls up enumeration options into CrmPicklistValues, ignoring non-enum props", async () => {
			const adapter = new HubSpotCrmAdapter({
				authStrategy: AUTH,
				fetch: routedFetch([
					{
						matcher: matchPath("/crm/v3/properties/deals"),
						response: jsonResponse(PROPS_WITH_ENUMERATIONS),
					},
				]),
			});
			const picklists = await adapter.describePicklists(CREDS, "opportunity");
			expect(Object.keys(picklists)).toEqual(["deal_category"]);
			expect(picklists.deal_category).toHaveLength(3);
			expect(picklists.deal_category[0]).toEqual({
				value: "sales",
				label: "Sales",
				isDefault: false,
				isActive: true,
			});
			expect(picklists.deal_category[2]).toEqual({
				value: "legacy",
				label: "Legacy",
				isDefault: false,
				isActive: false,
			});
		});

		it("handles property with no options (empty options array)", async () => {
			const adapter = new HubSpotCrmAdapter({
				authStrategy: AUTH,
				fetch: routedFetch([
					{
						matcher: matchPath("/crm/v3/properties/deals"),
						response: jsonResponse({
							results: [
								{
									name: "status",
									label: "Status",
									type: "enumeration",
									fieldType: "select",
									groupName: "info",
								},
							],
						}),
					},
				]),
			});
			const picklists = await adapter.describePicklists(CREDS, "opportunity");
			expect(picklists.status).toEqual([]);
		});

		it("ignores recordTypeExternalId (HubSpot has no record types)", async () => {
			const adapter = new HubSpotCrmAdapter({
				authStrategy: AUTH,
				fetch: routedFetch([
					{
						matcher: matchPath("/crm/v3/properties/deals"),
						response: jsonResponse({ results: [] }),
					},
				]),
			});
			const picklists = await adapter.describePicklists(
				CREDS,
				"opportunity",
				"ignored-record-type",
			);
			expect(picklists).toEqual({});
		});
	});

	describe("custom properties", () => {
		it("merges opts.customProperties into the search properties list", async () => {
			const seenBodies: string[] = [];
			const fetchImpl: FetchLike = async (input, init) => {
				const url = String(input);
				if (url.includes("/pipelines/")) return jsonResponse({ results: [] });
				if (url.includes("/search")) {
					seenBodies.push(String(init?.body));
					return jsonResponse({ total: 0, results: [] });
				}
				throw new Error(`unmatched ${url}`);
			};
			const adapter = new HubSpotCrmAdapter({
				authStrategy: AUTH,
				fetch: fetchImpl,
				customProperties: {
					opportunity: ["meridian_custom_arr", "deal_category"],
				},
			});
			await adapter.sync(CREDS, "opportunity", {});
			const body = JSON.parse(seenBodies[0]);
			expect(body.properties).toEqual(
				expect.arrayContaining(["meridian_custom_arr"]),
			);
			expect(body.properties).toEqual(
				expect.arrayContaining(["deal_category"]),
			);
			expect(body.properties).toEqual(expect.arrayContaining(["dealname"]));
		});
	});
});
