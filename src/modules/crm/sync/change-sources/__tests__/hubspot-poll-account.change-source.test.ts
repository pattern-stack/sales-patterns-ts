/**
 * Unit tests for HubSpotPollAccountChangeSource.
 *
 * Spec: /specs/2026-04-25-converge-crm-sync-on-subsystem.md §Design Phase 1b
 * Step 3. Coverage focuses on the entity-specific differences vs the
 * opportunity test (label, entityType pass-through to adapter, fingerprint
 * key namespacing). Shared body coverage (cursor advance, dedupKey, etc.)
 * lives in the opportunity sister test.
 */

import { describe, expect, it, mock } from "bun:test";
import type { CanonicalAccount } from "@integrations/canonical/crm/canonical-account";
import type { SyncSubscription } from "@modules/sync_subscriptions/sync_subscription.entity";
import { fingerprintFields } from "../../../loopback/fingerprint";
import type { ILoopbackFingerprintStore } from "../../../loopback";
import { HubSpotPollAccountChangeSource } from "../hubspot-poll-account.change-source";

function makeAuth() {
	return { resolve: mock(async () => ({ accessToken: "tok" })) };
}

function makeAdapter(syncResult: {
	records: CanonicalAccount[];
	cursor: Record<string, string | undefined>;
	hasMore: boolean;
}) {
	return { sync: mock(async () => syncResult) };
}

function makeIntegrationService(userId = "user-1") {
	return { findById: mock(async () => ({ id: "int-1", userId })) };
}

function makeFingerprintStore(initial: Map<string, string> = new Map()) {
	const store = new Map(initial);
	const port: ILoopbackFingerprintStore = {
		check: mock(async (entityType: string, externalId: string) => {
			const fp = store.get(`${entityType}:${externalId}`);
			return fp ? { fingerprint: fp, recordedAt: new Date() } : null;
		}) as ILoopbackFingerprintStore["check"],
		clear: mock(async (entityType: string, externalId: string) => {
			store.delete(`${entityType}:${externalId}`);
		}) as ILoopbackFingerprintStore["clear"],
		record: mock(async () => undefined) as ILoopbackFingerprintStore["record"],
	};
	return { port, store };
}

function makeSub(): SyncSubscription {
	return {
		id: "sub-acct",
		integrationId: "int-1",
		adapter: "crm-sync",
		domain: "account",
		externalRef: null,
		enabled: true,
		config: null,
		cursor: null,
		lastSyncAt: null,
		createdAt: new Date(),
		updatedAt: new Date(),
	} as SyncSubscription;
}

function makeAccount(overrides: Partial<CanonicalAccount> = {}): CanonicalAccount {
	return {
		type: "account",
		externalId: "company-1",
		lastModifiedAt: new Date("2026-04-25T10:00:00Z"),
		fields: {},
		providerMetadata: {},
		name: "Acme Corp",
		website: null,
		parentAccountExternalId: null,
		...overrides,
	};
}

describe("HubSpotPollAccountChangeSource", () => {
	it("has label 'hubspot-poll-account'", () => {
		const fp = makeFingerprintStore();
		const source = new HubSpotPollAccountChangeSource(
			makeAuth() as never,
			makeAdapter({ records: [], cursor: {}, hasMore: false }) as never,
			makeIntegrationService() as never,
			fp.port,
		);
		expect(source.label).toBe("hubspot-poll-account");
	});

	it("calls adapter.sync with entityType='account'", async () => {
		const adapter = makeAdapter({ records: [], cursor: {}, hasMore: false });
		const fp = makeFingerprintStore();
		const source = new HubSpotPollAccountChangeSource(
			makeAuth() as never,
			adapter as never,
			makeIntegrationService() as never,
			fp.port,
		);

		await Array.fromAsync(source.listChanges(makeSub(), null));

		const [, entityType] = (adapter.sync as ReturnType<typeof mock>).mock
			.calls[0] as [unknown, string];
		expect(entityType).toBe("account");
	});

	it("loopback fingerprint keyed under 'account:<externalId>' (not 'opportunity:')", async () => {
		const rec = makeAccount({ externalId: "acme-1" });
		const fp = makeFingerprintStore(
			new Map([
				[
					"account:acme-1",
					fingerprintFields(rec as unknown as Record<string, unknown>),
				],
			]),
		);
		const adapter = makeAdapter({
			records: [rec],
			cursor: {},
			hasMore: false,
		});
		const source = new HubSpotPollAccountChangeSource(
			makeAuth() as never,
			adapter as never,
			makeIntegrationService() as never,
			fp.port,
		);

		const out = await Array.fromAsync(source.listChanges(makeSub(), null));
		expect(out).toHaveLength(0); // skipped (loopback)
		expect(fp.store.size).toBe(0); // fingerprint cleared
	});
});
