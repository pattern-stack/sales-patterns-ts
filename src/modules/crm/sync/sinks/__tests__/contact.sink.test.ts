/**
 * Unit tests for ContactSink.
 *
 * Spec: /specs/2026-04-25-converge-crm-sync-on-subsystem.md §Design §1.
 *
 * Coverage parallels account.sink.test.ts:
 *   - findByExternalId returns canonical with `fields` bag populated (R1 #4)
 *   - upsertByExternalId create case
 *   - upsertByExternalId update case
 *   - cross-entity FK resolution success (parent already in DB)
 *   - cross-entity FK best-effort failure (parent missing -> accountId null)
 *   - tx-rollback-on-failure
 *   - softDeleteByExternalId
 */

import { describe, expect, it, mock } from "bun:test";
import type { Account } from "@modules/accounts/account.entity";
import type { Contact } from "@modules/contacts/contact.entity";
import { ContactSink } from "../contact.sink";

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

function makeContact(overrides: Partial<Contact> = {}): Contact {
	return {
		id: "contact-1",
		userId: "user-1",
		externalId: "ext-contact-1",
		provider: "hubspot-crm",
		providerMetadata: {},
		firstName: "Jane",
		lastName: "Doe",
		email: "jane@example.com",
		accountId: null,
		createdAt: new Date(),
		updatedAt: new Date(),
		deletedAt: null,
		...overrides,
	} as Contact;
}

function makeContactService() {
	return {
		create: mock(async (input: Partial<Contact>) =>
			makeContact({ ...input, id: "contact-new" }),
		),
		update: mock(async (id: string, input: Partial<Contact>) =>
			makeContact({ ...input, id }),
		),
		delete: mock(async () => undefined),
	};
}

function makeFieldValueService(merged: Record<string, unknown> = {}) {
	return {
		findMergedByEntity: mock(async () => merged),
		upsertFieldsTransactional: mock(async () => undefined),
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
	contact?: Contact | null;
	parent?: Account | null;
	mergedFields?: Record<string, unknown>;
	knownFieldKeys?: string[];
	upsertFieldsImpl?: () => Promise<void>;
}) {
	const contactRepo = {
		findByUserIdAndExternalId: mock(async () => opts.contact ?? null),
		findById: mock(async () => null),
	};
	const accountRepo = {
		findByUserIdAndExternalId: mock(async () => opts.parent ?? null),
		findById: mock(async () => opts.parent ?? null),
	};
	const service = makeContactService();
	const fields = {
		findMergedByEntity: mock(async () => opts.mergedFields ?? {}),
		upsertFieldsTransactional: opts.upsertFieldsImpl
			? mock(opts.upsertFieldsImpl)
			: mock(async () => undefined),
	};
	const fieldDefs = makeFieldDefRepo(opts.knownFieldKeys ?? []);
	const db = makeDb();
	const sink = new ContactSink(
		service as never,
		contactRepo as never,
		accountRepo as never,
		fields as never,
		fieldDefs as never,
		db as never,
	);
	return { sink, service, contactRepo, accountRepo, fields, fieldDefs, db };
}

describe("ContactSink", () => {
	describe("findByExternalId", () => {
		it("returns null when row missing", async () => {
			const { sink, fields } = makeSink({ contact: null });
			expect(await sink.findByExternalId("user-1", "missing")).toBeNull();
			expect(fields.findMergedByEntity).not.toHaveBeenCalled();
		});

		it("returns canonical with merged fields populated", async () => {
			const merged = { custom_a: "v" };
			const { sink, fields } = makeSink({
				contact: makeContact({ id: "c-1" }),
				mergedFields: merged,
			});
			const canonical = await sink.findByExternalId("user-1", "ext-1");
			expect(canonical?.fields).toEqual(merged);
			expect(fields.findMergedByEntity).toHaveBeenCalledWith(
				"contact",
				"c-1",
			);
		});
	});

	describe("upsertByExternalId", () => {
		const baseRecord = {
			type: "contact" as const,
			externalId: "ext-c",
			lastModifiedAt: new Date(),
			fields: {},
			providerMetadata: {},
			firstName: "Jane",
			lastName: "Doe",
			email: "jane@example.com",
			accountExternalId: null,
		};

		it("creates a new row when existing=null", async () => {
			const { sink, service } = makeSink({ contact: null });
			await sink.upsertByExternalId("user-1", baseRecord, "hubspot-crm");
			expect(service.create).toHaveBeenCalled();
			expect(service.update).not.toHaveBeenCalled();
		});

		it("updates an existing row when found", async () => {
			const existing = makeContact({ id: "contact-existing" });
			const { sink, service } = makeSink({ contact: existing });
			await sink.upsertByExternalId("user-1", baseRecord, "hubspot-crm");
			expect(service.update).toHaveBeenCalledWith(
				"contact-existing",
				expect.any(Object),
				expect.anything(),
			);
			expect(service.create).not.toHaveBeenCalled();
		});

		it("resolves accountId when parent account already in DB (FK success)", async () => {
			const parent = makeAccount({ id: "acct-parent", externalId: "ext-acct-1" });
			const { sink, service } = makeSink({ contact: null, parent });
			await sink.upsertByExternalId(
				"user-1",
				{ ...baseRecord, accountExternalId: "ext-acct-1" },
				"hubspot-crm",
			);
			expect(service.create).toHaveBeenCalledWith(
				expect.objectContaining({ accountId: "acct-parent" }),
				expect.anything(),
			);
		});

		it("leaves accountId null when parent missing (FK best-effort)", async () => {
			const { sink, service } = makeSink({ contact: null, parent: null });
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
				contact: null,
				knownFieldKeys: ["custom_a"],
				upsertFieldsImpl: async () => {
					throw new Error("eav-failed");
				},
			});
			await expect(
				sink.upsertByExternalId(
					"user-1",
					{ ...baseRecord, fields: { custom_a: "v" } },
					"hubspot-crm",
				),
			).rejects.toThrow("eav-failed");
		});
	});

	describe("softDeleteByExternalId", () => {
		it("returns null when row absent", async () => {
			const { sink, service } = makeSink({ contact: null });
			expect(
				await sink.softDeleteByExternalId("user-1", "missing"),
			).toBeNull();
			expect(service.delete).not.toHaveBeenCalled();
		});

		it("calls service.delete when row exists", async () => {
			const existing = makeContact({ id: "c-1" });
			const { sink, service } = makeSink({ contact: existing });
			expect(await sink.softDeleteByExternalId("user-1", "ext-1")).toEqual({
				id: "c-1",
			});
			expect(service.delete).toHaveBeenCalledWith("c-1");
		});
	});
});
