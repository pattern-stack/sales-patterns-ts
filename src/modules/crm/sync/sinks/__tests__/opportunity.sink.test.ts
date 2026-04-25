/**
 * Unit tests for OpportunitySink.
 *
 * Spec: /specs/2026-04-25-converge-crm-sync-on-subsystem.md §Design §1.
 *
 * Coverage parallels account.sink.test.ts + contact.sink.test.ts:
 *   - findByExternalId returns canonical with `fields` bag (R1 #4) and
 *     pipelineExternalId/recordTypeExternalId set to null (handled by
 *     differ ignore list per R1 #3)
 *   - upsertByExternalId create + update cases
 *   - cross-entity FK resolution success / best-effort failure
 *   - canonicalState derivation via suggestDealState (verifies stage flows
 *     through the right transform)
 *   - tx-rollback-on-failure
 *   - softDeleteByExternalId
 */

import { describe, expect, it, mock } from "bun:test";
import type { Account } from "@modules/accounts/account.entity";
import type { Opportunity } from "@modules/opportunities/opportunity.entity";
import { OpportunitySink } from "../opportunity.sink";

function makeAccount(overrides: Partial<Account> = {}): Account {
	return {
		id: "acct-1",
		userId: "user-1",
		externalId: "ext-acct-1",
		provider: "hubspot-crm",
		providerMetadata: {},
		name: "Acme",
		website: null,
		parentAccountId: null,
		createdAt: new Date(),
		updatedAt: new Date(),
		deletedAt: null,
		...overrides,
	} as Account;
}

function makeOpp(overrides: Partial<Opportunity> = {}): Opportunity {
	return {
		id: "opp-1",
		userId: "user-1",
		externalId: "ext-opp-1",
		provider: "hubspot-crm",
		providerMetadata: {},
		name: "Deal A",
		stageName: "qualification",
		canonicalState: "qualifying",
		amount: "1000",
		closeDate: null,
		isClosed: false,
		isWon: false,
		ownerExternalId: null,
		accountId: null,
		createdAt: new Date(),
		updatedAt: new Date(),
		deletedAt: null,
		...overrides,
	} as Opportunity;
}

function makeOppService() {
	return {
		create: mock(async (input: Partial<Opportunity>) =>
			makeOpp({ ...input, id: "opp-new" }),
		),
		update: mock(async (id: string, input: Partial<Opportunity>) =>
			makeOpp({ ...input, id }),
		),
		delete: mock(async () => undefined),
	};
}

function makeFieldDefRepo(keys: string[] = []) {
	return {
		findByUserIdAndEntityType: mock(async () =>
			keys.map((k) => ({ id: `def-${k}`, key: k })),
		),
	};
}

function makeDb() {
	return {
		transaction: mock(async (fn: (tx: unknown) => Promise<unknown>) =>
			fn({} as unknown),
		),
	};
}

function makeSink(opts: {
	opportunity?: Opportunity | null;
	parent?: Account | null;
	mergedFields?: Record<string, unknown>;
	knownFieldKeys?: string[];
	upsertFieldsImpl?: () => Promise<void>;
}) {
	const oppRepo = {
		findByUserIdAndExternalId: mock(async () => opts.opportunity ?? null),
		findById: mock(async () => opts.opportunity ?? null),
	};
	const accountRepo = {
		findByUserIdAndExternalId: mock(async () => opts.parent ?? null),
		findById: mock(async () => opts.parent ?? null),
	};
	const service = makeOppService();
	const fields = {
		findMergedByEntity: mock(async () => opts.mergedFields ?? {}),
		upsertFieldsTransactional: opts.upsertFieldsImpl
			? mock(opts.upsertFieldsImpl)
			: mock(async () => undefined),
	};
	const fieldDefs = makeFieldDefRepo(opts.knownFieldKeys ?? []);
	const db = makeDb();
	const sink = new OpportunitySink(
		service as never,
		oppRepo as never,
		accountRepo as never,
		fields as never,
		fieldDefs as never,
		db as never,
	);
	return { sink, service, oppRepo, accountRepo, fields, fieldDefs, db };
}

describe("OpportunitySink", () => {
	describe("findByExternalId", () => {
		it("returns null when row missing", async () => {
			const { sink, fields } = makeSink({ opportunity: null });
			expect(await sink.findByExternalId("user-1", "missing")).toBeNull();
			expect(fields.findMergedByEntity).not.toHaveBeenCalled();
		});

		it("returns canonical with merged fields and null pipeline/recordType", async () => {
			const merged = { custom_arr: "100", hs_object_id: 42 };
			const { sink, fields } = makeSink({
				opportunity: makeOpp({ id: "opp-1", externalId: "ext-1" }),
				mergedFields: merged,
			});
			const canonical = await sink.findByExternalId("user-1", "ext-1");
			expect(canonical?.fields).toEqual(merged);
			// Per spec §Design §1 (R1 #3) — projection sets these to null;
			// differ's ignore list prevents false positives.
			expect(canonical?.pipelineExternalId).toBeNull();
			expect(canonical?.recordTypeExternalId).toBeNull();
			expect(fields.findMergedByEntity).toHaveBeenCalledWith(
				"opportunity",
				"opp-1",
			);
		});
	});

	describe("upsertByExternalId", () => {
		const baseRecord = {
			type: "opportunity" as const,
			externalId: "ext-opp",
			lastModifiedAt: new Date(),
			fields: {},
			providerMetadata: {},
			name: "Deal A",
			stage: "qualification",
			amount: 1000,
			closeDate: null,
			isClosed: false,
			isWon: false,
			ownerExternalId: null,
			accountExternalId: null,
			recordTypeExternalId: null,
			pipelineExternalId: null,
		};

		it("creates a new row when existing=null", async () => {
			const { sink, service } = makeSink({ opportunity: null });
			await sink.upsertByExternalId("user-1", baseRecord, "hubspot-crm");
			expect(service.create).toHaveBeenCalled();
			expect(service.update).not.toHaveBeenCalled();
		});

		it("updates an existing row", async () => {
			const existing = makeOpp({ id: "opp-existing" });
			const { sink, service } = makeSink({ opportunity: existing });
			await sink.upsertByExternalId("user-1", baseRecord, "hubspot-crm");
			expect(service.update).toHaveBeenCalledWith(
				"opp-existing",
				expect.any(Object),
				expect.anything(),
			);
		});

		it("derives canonicalState from stage via suggestDealState", async () => {
			const { sink, service } = makeSink({ opportunity: null });
			await sink.upsertByExternalId(
				"user-1",
				{ ...baseRecord, stage: "closed won", isClosed: true, isWon: true },
				"hubspot-crm",
			);
			expect(service.create).toHaveBeenCalled();
			const writeArg = service.create.mock.calls[0]?.[0] as Partial<Opportunity>;
			// suggestDealState maps closed/won to 'closed_won'
			expect(writeArg.canonicalState).toBe("closed_won");
			expect(writeArg.amount).toBe("1000");
		});

		it("converts numeric amount to decimal-string for storage", async () => {
			const { sink, service } = makeSink({ opportunity: null });
			await sink.upsertByExternalId(
				"user-1",
				{ ...baseRecord, amount: 12345.67 },
				"hubspot-crm",
			);
			const writeArg = service.create.mock.calls[0]?.[0] as Partial<Opportunity>;
			expect(writeArg.amount).toBe("12345.67");
		});

		it("resolves accountId when parent account in DB (FK success)", async () => {
			const parent = makeAccount({ id: "acct-1", externalId: "ext-acct" });
			const { sink, service } = makeSink({ opportunity: null, parent });
			await sink.upsertByExternalId(
				"user-1",
				{ ...baseRecord, accountExternalId: "ext-acct" },
				"hubspot-crm",
			);
			expect(service.create).toHaveBeenCalledWith(
				expect.objectContaining({ accountId: "acct-1" }),
				expect.anything(),
			);
		});

		it("leaves accountId null when parent missing (FK best-effort)", async () => {
			const { sink, service } = makeSink({ opportunity: null, parent: null });
			await sink.upsertByExternalId(
				"user-1",
				{ ...baseRecord, accountExternalId: "missing-parent" },
				"hubspot-crm",
			);
			expect(service.create).toHaveBeenCalledWith(
				expect.objectContaining({ accountId: null }),
				expect.anything(),
			);
		});

		it("rolls back when EAV write throws", async () => {
			const { sink } = makeSink({
				opportunity: null,
				knownFieldKeys: ["custom_arr"],
				upsertFieldsImpl: async () => {
					throw new Error("eav-failed");
				},
			});
			await expect(
				sink.upsertByExternalId(
					"user-1",
					{ ...baseRecord, fields: { custom_arr: "100" } },
					"hubspot-crm",
				),
			).rejects.toThrow("eav-failed");
		});
	});

	describe("softDeleteByExternalId", () => {
		it("returns null when row absent", async () => {
			const { sink, service } = makeSink({ opportunity: null });
			expect(
				await sink.softDeleteByExternalId("user-1", "missing"),
			).toBeNull();
			expect(service.delete).not.toHaveBeenCalled();
		});

		it("calls service.delete and returns id when row exists", async () => {
			const existing = makeOpp({ id: "opp-1" });
			const { sink, service } = makeSink({ opportunity: existing });
			expect(await sink.softDeleteByExternalId("user-1", "ext-1")).toEqual({
				id: "opp-1",
			});
			expect(service.delete).toHaveBeenCalledWith("opp-1");
		});
	});
});
