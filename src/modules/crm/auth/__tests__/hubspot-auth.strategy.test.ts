import { describe, expect, it, mock } from "bun:test";
import type {
	DecryptedIntegration,
	IntegrationService,
} from "@modules/integrations/integration.service";
import type { RefreshIntegrationUseCase } from "@modules/integrations/use-cases/refresh-integration.use-case";
import { HubSpotAuthStrategy } from "../hubspot-auth.strategy";
import type { HubSpotOAuthConfig } from "../hubspot-oauth-config";
import { IntegrationBrokenError } from "../oauth2-refresh.strategy";

const CONFIG: HubSpotOAuthConfig = {
	clientId: "hs-client-id",
	clientSecret: "hs-client-secret",
	redirectUri: "http://localhost:9000/crm/oauth/hubspot/callback",
	scopes: ["oauth", "crm.objects.deals.read"],
};

function makeIntegration(
	overrides: Partial<DecryptedIntegration> = {},
): DecryptedIntegration {
	return {
		id: "int-hs-1",
		userId: "u1",
		provider: "hubspot-crm",
		externalAccountId: "343182496",
		accessToken: "valid-hs-access",
		refreshToken: "valid-hs-refresh",
		expiresAt: new Date("2026-04-20T01:00:00Z"),
		providerMetadata: {
			hubId: 343182496,
			hubDomain: "dealbrain-sandbox.hubspot.com",
		},
		createdAt: new Date("2026-04-20T00:00:00Z"),
		updatedAt: new Date("2026-04-20T00:00:00Z"),
		deletedAt: null,
		...overrides,
	};
}

function makeService(
	integration: DecryptedIntegration | null,
): IntegrationService {
	return {
		findByIdDecrypted: mock(async () => integration),
	} as unknown as IntegrationService;
}

function makeRefreshUseCase(): RefreshIntegrationUseCase {
	return {
		execute: mock(async () => ({}) as never),
	} as unknown as RefreshIntegrationUseCase;
}

function jsonResponse(body: unknown, status = 200): Response {
	return new Response(JSON.stringify(body), {
		status,
		headers: { "content-type": "application/json" },
	});
}

describe("HubSpotAuthStrategy", () => {
	it("returns cached credentials when token is not expiring", async () => {
		// token expires at 01:00Z; now = 00:30Z → 30 min away, outside 5-min window
		const now = new Date("2026-04-20T00:30:00Z").getTime();
		const service = makeService(makeIntegration());
		const refresh = makeRefreshUseCase();
		const fetchMock = mock(async () => new Response());
		const strategy = new HubSpotAuthStrategy({
			integrationService: service,
			refreshUseCase: refresh,
			config: CONFIG,
			fetch: fetchMock,
			now: () => now,
		});

		const creds = await strategy.resolve("int-hs-1");
		expect(creds.accessToken).toBe("valid-hs-access");
		expect(creds.instanceUrl).toBeUndefined();
		expect(fetchMock).not.toHaveBeenCalled();
		expect(refresh.execute).not.toHaveBeenCalled();
	});

	it("refreshes when token expires within safety window", async () => {
		// now = expiresAt - 2min → inside 5-min safety window
		const now = new Date("2026-04-20T00:58:00Z").getTime();
		const service = makeService(makeIntegration());
		const refresh = makeRefreshUseCase();
		const fetchMock = mock(async () =>
			jsonResponse({
				access_token: "new-hs-access",
				refresh_token: "new-hs-refresh",
				expires_in: 1800,
			}),
		);
		const strategy = new HubSpotAuthStrategy({
			integrationService: service,
			refreshUseCase: refresh,
			config: CONFIG,
			fetch: fetchMock,
			now: () => now,
		});

		const creds = await strategy.resolve("int-hs-1");
		expect(creds.accessToken).toBe("new-hs-access");
		expect(fetchMock).toHaveBeenCalledTimes(1);
		expect(refresh.execute).toHaveBeenCalledTimes(1);
	});

	it("POSTs to api.hubapi.com/oauth/v1/token with form-urlencoded body", async () => {
		const now = new Date("2026-04-20T02:00:00Z").getTime();
		const service = makeService(makeIntegration());
		const fetchMock = mock(async () =>
			jsonResponse({
				access_token: "new-hs-access",
				refresh_token: "new-hs-refresh",
				expires_in: 1800,
			}),
		);
		const strategy = new HubSpotAuthStrategy({
			integrationService: service,
			refreshUseCase: makeRefreshUseCase(),
			config: CONFIG,
			fetch: fetchMock,
			now: () => now,
		});

		await strategy.resolve("int-hs-1");

		expect(fetchMock).toHaveBeenCalledTimes(1);
		const [url, init] = fetchMock.mock.calls[0] as unknown as [
			string,
			RequestInit,
		];
		expect(url).toBe("https://api.hubapi.com/oauth/v1/token");
		expect(init.method).toBe("POST");
		const headers = init.headers as Record<string, string>;
		expect(headers["Content-Type"]).toBe("application/x-www-form-urlencoded");
		// Body is urlencoded string — parse to assert params
		const body = new URLSearchParams(init.body as string);
		expect(body.get("grant_type")).toBe("refresh_token");
		expect(body.get("refresh_token")).toBe("valid-hs-refresh");
		expect(body.get("client_id")).toBe("hs-client-id");
		expect(body.get("client_secret")).toBe("hs-client-secret");
		// Load-bearing: HubSpot requires redirect_uri on refresh (SFDC doesn't)
		expect(body.get("redirect_uri")).toBe(CONFIG.redirectUri);
	});

	it("persists the rotated refresh_token (HubSpot always rotates)", async () => {
		const now = new Date("2026-04-20T02:00:00Z").getTime();
		const service = makeService(makeIntegration());
		const refresh = makeRefreshUseCase();
		const strategy = new HubSpotAuthStrategy({
			integrationService: service,
			refreshUseCase: refresh,
			config: CONFIG,
			fetch: mock(async () =>
				jsonResponse({
					access_token: "new-hs-access",
					refresh_token: "new-hs-refresh",
					expires_in: 1800,
				}),
			),
			now: () => now,
		});

		await strategy.resolve("int-hs-1");

		expect(refresh.execute).toHaveBeenCalledTimes(1);
		const [input] = (refresh.execute as ReturnType<typeof mock>).mock.calls[0];
		expect(input.accessToken).toBe("new-hs-access");
		expect(input.refreshToken).toBe("new-hs-refresh"); // rotation persisted
		expect(input.expiresAt).toBeInstanceOf(Date);
		expect(input.expiresAt.getTime()).toBe(now + 1800 * 1000);
	});

	it("force-refreshes when opts.forceRefresh is set", async () => {
		const now = new Date("2026-04-20T00:30:00Z").getTime();
		const service = makeService(makeIntegration());
		const fetchMock = mock(async () =>
			jsonResponse({
				access_token: "forced-hs-access",
				refresh_token: "forced-hs-refresh",
				expires_in: 1800,
			}),
		);
		const strategy = new HubSpotAuthStrategy({
			integrationService: service,
			refreshUseCase: makeRefreshUseCase(),
			config: CONFIG,
			fetch: fetchMock,
			now: () => now,
		});

		const creds = await strategy.resolve("int-hs-1", { forceRefresh: true });
		expect(creds.accessToken).toBe("forced-hs-access");
		expect(fetchMock).toHaveBeenCalledTimes(1);
	});

	it("throws IntegrationBrokenError on 400 invalid_grant", async () => {
		const now = new Date("2026-04-20T02:00:00Z").getTime();
		const service = makeService(makeIntegration());
		const strategy = new HubSpotAuthStrategy({
			integrationService: service,
			refreshUseCase: makeRefreshUseCase(),
			config: CONFIG,
			fetch: mock(async () =>
				jsonResponse(
					{
						error: "invalid_grant",
						error_description: "refresh_token is invalid",
					},
					400,
				),
			),
			now: () => now,
		});
		await expect(strategy.resolve("int-hs-1")).rejects.toThrow(
			IntegrationBrokenError,
		);
	});

	it("throws IntegrationBrokenError on 400 invalid_token (HubSpot variant)", async () => {
		const now = new Date("2026-04-20T02:00:00Z").getTime();
		const service = makeService(makeIntegration());
		const strategy = new HubSpotAuthStrategy({
			integrationService: service,
			refreshUseCase: makeRefreshUseCase(),
			config: CONFIG,
			fetch: mock(async () =>
				jsonResponse(
					{ error: "invalid_token", error_description: "token revoked" },
					400,
				),
			),
			now: () => now,
		});
		await expect(strategy.resolve("int-hs-1")).rejects.toThrow(
			IntegrationBrokenError,
		);
	});

	it("throws IntegrationBrokenError when integration has no refresh_token", async () => {
		const now = new Date("2026-04-20T02:00:00Z").getTime();
		const service = makeService(makeIntegration({ refreshToken: null }));
		const strategy = new HubSpotAuthStrategy({
			integrationService: service,
			refreshUseCase: makeRefreshUseCase(),
			config: CONFIG,
			fetch: mock(),
			now: () => now,
		});
		await expect(strategy.resolve("int-hs-1")).rejects.toThrow(
			IntegrationBrokenError,
		);
	});

	it("throws generic error on non-invalid_grant refresh failure", async () => {
		const now = new Date("2026-04-20T02:00:00Z").getTime();
		const service = makeService(makeIntegration());
		const strategy = new HubSpotAuthStrategy({
			integrationService: service,
			refreshUseCase: makeRefreshUseCase(),
			config: CONFIG,
			fetch: mock(async () => jsonResponse({ error: "server_error" }, 500)),
			now: () => now,
		});
		await expect(strategy.resolve("int-hs-1")).rejects.toThrow(
			/hubspot-crm token refresh failed/,
		);
	});

	it("rejects non-HubSpot integrations", async () => {
		const service = makeService(
			makeIntegration({ provider: "salesforce-crm" }),
		);
		const strategy = new HubSpotAuthStrategy({
			integrationService: service,
			refreshUseCase: makeRefreshUseCase(),
			config: CONFIG,
			fetch: mock(),
			now: () => 0,
		});
		await expect(strategy.resolve("int-hs-1")).rejects.toThrow(
			/non-hubspot-crm/,
		);
	});

	it("throws when integration is not found", async () => {
		const strategy = new HubSpotAuthStrategy({
			integrationService: makeService(null),
			refreshUseCase: makeRefreshUseCase(),
			config: CONFIG,
			fetch: mock(),
			now: () => 0,
		});
		await expect(strategy.resolve("nope")).rejects.toThrow(/not found/);
	});

	it("dev-placeholder creds surface IntegrationBrokenError at use time (Fix 2 credential-load test)", async () => {
		// Simulates module boot without real HubSpot env vars. The HUBSPOT_OAUTH_CONFIG
		// factory falls back to dev-placeholder clientId/clientSecret. When the strategy
		// attempts a token refresh with those placeholder creds, HubSpot returns
		// invalid_grant — confirming the error surfaces at use time, not at boot time.
		const devConfig: HubSpotOAuthConfig = {
			clientId: "dev-placeholder",
			clientSecret: "dev-placeholder",
			redirectUri: "http://localhost:9000/crm/oauth/hubspot/callback",
			scopes: ["oauth"],
		};
		const now = new Date("2026-04-20T02:00:00Z").getTime(); // past expiresAt → forces refresh
		const service = makeService(makeIntegration());
		const strategy = new HubSpotAuthStrategy({
			integrationService: service,
			refreshUseCase: makeRefreshUseCase(),
			config: devConfig,
			fetch: mock(async () =>
				jsonResponse(
					{
						error: "invalid_grant",
						error_description: "refresh_token is invalid",
					},
					400,
				),
			),
			now: () => now,
		});
		await expect(strategy.resolve("int-hs-1")).rejects.toThrow(
			IntegrationBrokenError,
		);
	});
});
