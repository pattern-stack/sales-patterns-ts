import { describe, expect, it, mock } from "bun:test";
import type { CrmCredentials, IAuthStrategy } from "@integrations/ports/crm.port";
import type { IFieldDefinitionReader } from "@integrations/ports/field-definition-reader.port";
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

describe("HubSpotCrmAdapter — IFieldDefinitionReader lazy-load", () => {
	it("(a) first call loads defs and passes them to the search request", async () => {
		const listKeys = mock(async () => ["meridian_custom_arr"]);
		const reader: IFieldDefinitionReader = { listKeys };

		const seenProperties: string[][] = [];
		const fetchImpl: FetchLike = async (input, init) => {
			const url = String(input);
			if (url.includes("/pipelines/")) return jsonResponse({ results: [] });
			if (url.includes("/deals/search")) {
				const body = JSON.parse(String(init?.body ?? "{}")) as {
					properties?: string[];
				};
				seenProperties.push(body.properties ?? []);
				return jsonResponse({ total: 0, results: [] });
			}
			throw new Error(`unmatched ${url}`);
		};

		const adapter = new HubSpotCrmAdapter({
			authStrategy: AUTH,
			fetch: fetchImpl,
			fieldDefinitionReader: reader,
		});

		await adapter.sync(CREDS, "opportunity", {}, { userId: "u1" });

		expect(listKeys).toHaveBeenCalledTimes(1);
		expect(listKeys).toHaveBeenCalledWith("u1", "opportunity");
		expect(seenProperties[0]).toContain("meridian_custom_arr");
		expect(seenProperties[0]).toContain("dealname");
	});

	it("(b) second call uses cache — listKeys called only once", async () => {
		const listKeys = mock(async () => ["custom_field"]);
		const reader: IFieldDefinitionReader = { listKeys };

		const fetchImpl: FetchLike = async (input) => {
			const url = String(input);
			if (url.includes("/pipelines/")) return jsonResponse({ results: [] });
			if (url.includes("/search")) {
				return jsonResponse({ total: 0, results: [] });
			}
			throw new Error(`unmatched ${url}`);
		};

		const adapter = new HubSpotCrmAdapter({
			authStrategy: AUTH,
			fetch: fetchImpl,
			fieldDefinitionReader: reader,
		});

		await adapter.sync(CREDS, "opportunity", {}, { userId: "u1" });
		await adapter.sync(CREDS, "opportunity", {}, { userId: "u1" });

		expect(listKeys).toHaveBeenCalledTimes(1);
	});

	it("(c) different entityType loads separately — two listKeys calls, two cache entries", async () => {
		const listKeys = mock(async () => ["custom_field"]);
		const reader: IFieldDefinitionReader = { listKeys };

		const fetchImpl: FetchLike = async (input) => {
			const url = String(input);
			if (url.includes("/pipelines/")) return jsonResponse({ results: [] });
			if (url.includes("/search"))
				return jsonResponse({ total: 0, results: [] });
			throw new Error(`unmatched ${url}`);
		};

		const adapter = new HubSpotCrmAdapter({
			authStrategy: AUTH,
			fetch: fetchImpl,
			fieldDefinitionReader: reader,
		});

		await adapter.sync(CREDS, "opportunity", {}, { userId: "u1" });
		await adapter.sync(CREDS, "account", {}, { userId: "u1" });

		expect(listKeys).toHaveBeenCalledTimes(2);
		expect(listKeys).toHaveBeenCalledWith("u1", "opportunity");
		expect(listKeys).toHaveBeenCalledWith("u1", "account");
	});

	it("(regression) opts.customProperties takes priority over reader when both provided", async () => {
		const listKeys = mock(async () => ["reader_field"]);
		const reader: IFieldDefinitionReader = { listKeys };

		const seenProperties: string[][] = [];
		const fetchImpl: FetchLike = async (input, init) => {
			const url = String(input);
			if (url.includes("/pipelines/")) return jsonResponse({ results: [] });
			if (url.includes("/deals/search")) {
				const body = JSON.parse(String(init?.body ?? "{}")) as {
					properties?: string[];
				};
				seenProperties.push(body.properties ?? []);
				return jsonResponse({ total: 0, results: [] });
			}
			throw new Error(`unmatched ${url}`);
		};

		const adapter = new HubSpotCrmAdapter({
			authStrategy: AUTH,
			fetch: fetchImpl,
			customProperties: { opportunity: ["smoke_script_field"] },
			fieldDefinitionReader: reader,
		});

		await adapter.sync(CREDS, "opportunity", {}, { userId: "u1" });

		// reader must NOT be called — customProperties wins
		expect(listKeys).toHaveBeenCalledTimes(0);
		expect(seenProperties[0]).toContain("smoke_script_field");
		expect(seenProperties[0]).not.toContain("reader_field");
	});
});
