/**
 * Unit tests for TranscriptSink.
 *
 * Mirror of `account.sink.test.ts` — same coverage matrix:
 *   - findByExternalId returns canonical with merged fields bag
 *   - findByExternalId returns null when row missing
 *   - upsertByExternalId create case (existing=null, calls service.create + EAV upsert)
 *   - upsertByExternalId update case (existing=row, calls service.update + EAV upsert)
 *   - opportunity FK best-effort (parent missing in DB -> opportunityId null)
 *   - tx-rollback-on-failure (mid-tx EAV write throws -> rejects)
 *   - softDeleteByExternalId paths (null when absent, calls service.delete when present)
 */

import { describe, expect, it, mock } from "bun:test";
import type { Transcript } from "@modules/transcripts/transcript.entity";
import type { CanonicalTranscript } from "@integrations/canonical/transcript/canonical-transcript";
import { TranscriptSink } from "../transcript.sink";

function makeRow(overrides: Partial<Transcript> = {}): Transcript {
	return {
		id: "tx-1",
		userId: "user-1",
		opportunityId: null,
		source: "fathom-mock",
		title: "Demo call",
		occurredAt: new Date("2026-04-25T10:00:00Z"),
		durationSeconds: 1200,
		creatorName: "Avery Lin",
		creatorEmail: "avery@example.test",
		attendees: [{ email: "avery@example.test", name: "Avery Lin" }],
		transcript: "Speaker: Hello.",
		segments: null,
		summary: null,
		actionItems: null,
		calendarEventId: null,
		externalLink: null,
		provider: "fathom-mock-transcript",
		externalId: "ext-1",
		providerMetadata: {},
		createdBy: null,
		updatedBy: null,
		createdAt: new Date("2026-04-25T00:00:00Z"),
		updatedAt: new Date("2026-04-25T00:00:00Z"),
		deletedAt: null,
		...overrides,
	} as Transcript;
}

function makeCanonical(
	overrides: Partial<CanonicalTranscript> = {},
): CanonicalTranscript {
	return {
		type: "transcript",
		externalId: "ext-1",
		lastModifiedAt: new Date("2026-04-25T10:00:00Z"),
		fields: {},
		providerMetadata: { fathomRecordingId: "ext-1" },
		source: "fathom-mock",
		title: "Demo call",
		occurredAt: new Date("2026-04-25T10:00:00Z"),
		durationSeconds: 1200,
		creatorName: "Avery Lin",
		creatorEmail: "avery@example.test",
		attendees: [{ email: "avery@example.test", name: "Avery Lin" }],
		transcript: "Speaker: Hello.",
		segments: null,
		summary: null,
		actionItems: null,
		calendarEventId: null,
		externalLink: null,
		opportunityExternalId: null,
		...overrides,
	};
}

type TranscriptRepoMock = {
	findByUserIdAndExternalId: ReturnType<typeof mock>;
	findById: ReturnType<typeof mock>;
};
type TranscriptServiceMock = {
	create: ReturnType<typeof mock>;
	update: ReturnType<typeof mock>;
	delete: ReturnType<typeof mock>;
};
type OpportunityRepoMock = {
	findByUserIdAndExternalId: ReturnType<typeof mock>;
	findById: ReturnType<typeof mock>;
};
type FieldValueServiceMock = {
	findMergedByEntity: ReturnType<typeof mock>;
	upsertFieldsTransactional: ReturnType<typeof mock>;
};
type FieldDefRepoMock = {
	findByUserIdAndEntityType: ReturnType<typeof mock>;
};
type DbMock = { transaction: ReturnType<typeof mock> };

function makeTranscriptRepo(
	opts: { byExt?: Transcript | null; byId?: Transcript | null } = {},
): TranscriptRepoMock {
	return {
		findByUserIdAndExternalId: mock(async () => opts.byExt ?? null),
		findById: mock(async () => opts.byId ?? null),
	};
}

function makeTranscriptService(): TranscriptServiceMock {
	return {
		create: mock(async (input: Partial<Transcript>) =>
			makeRow({ ...input, id: "tx-new" }),
		),
		update: mock(async (id: string, input: Partial<Transcript>) =>
			makeRow({ ...input, id }),
		),
		delete: mock(async () => undefined),
	};
}

function makeOpportunityRepo(
	opts: {
		byExt?: { id: string; externalId: string } | null;
		byId?: { id: string; externalId: string } | null;
	} = {},
): OpportunityRepoMock {
	return {
		findByUserIdAndExternalId: mock(async () => opts.byExt ?? null),
		findById: mock(async () => opts.byId ?? null),
	};
}

function makeFieldValueService(
	merged: Record<string, unknown> = {},
): FieldValueServiceMock {
	return {
		findMergedByEntity: mock(async () => merged),
		upsertFieldsTransactional: mock(async () => undefined),
	};
}

function makeFieldDefRepo(keys: string[] = []): FieldDefRepoMock {
	return {
		findByUserIdAndEntityType: mock(async () =>
			keys.map((k) => ({ id: `def-${k}`, key: k })),
		),
	};
}

function makeDb(): DbMock {
	return {
		transaction: mock(async (fn: (tx: unknown) => Promise<unknown>) =>
			fn({} as unknown),
		),
	};
}

function makeSink(opts: {
	transcriptRepo?: TranscriptRepoMock;
	transcripts?: TranscriptServiceMock;
	opportunityRepo?: OpportunityRepoMock;
	fields?: FieldValueServiceMock;
	fieldDefs?: FieldDefRepoMock;
	db?: DbMock;
} = {}): TranscriptSink {
	return new TranscriptSink(
		(opts.transcripts ?? makeTranscriptService()) as never,
		(opts.transcriptRepo ?? makeTranscriptRepo()) as never,
		(opts.opportunityRepo ?? makeOpportunityRepo()) as never,
		(opts.fields ?? makeFieldValueService()) as never,
		(opts.fieldDefs ?? makeFieldDefRepo()) as never,
		(opts.db ?? makeDb()) as never,
	);
}

describe("TranscriptSink", () => {
	describe("findByExternalId", () => {
		it("returns null when local row not found", async () => {
			const transcriptRepo = makeTranscriptRepo({ byExt: null });
			const fields = makeFieldValueService();
			const sink = makeSink({ transcriptRepo, fields });
			expect(await sink.findByExternalId("user-1", "missing")).toBeNull();
			expect(fields.findMergedByEntity).not.toHaveBeenCalled();
		});

		it("returns canonical with merged fields bag populated", async () => {
			const row = makeRow({ id: "tx-1", externalId: "ext-1" });
			const merged = { sentiment: "positive", talk_ratio: 0.42 };
			const transcriptRepo = makeTranscriptRepo({ byExt: row });
			const fields = makeFieldValueService(merged);
			const sink = makeSink({ transcriptRepo, fields });

			const canonical = await sink.findByExternalId("user-1", "ext-1");
			expect(canonical).not.toBeNull();
			expect(canonical?.type).toBe("transcript");
			expect(canonical?.externalId).toBe("ext-1");
			expect(canonical?.fields).toEqual(merged);
			expect(fields.findMergedByEntity).toHaveBeenCalledWith(
				"transcript",
				"tx-1",
			);
		});

		it("resolves opportunityExternalId via opportunityRepo.findById when present", async () => {
			const row = makeRow({ opportunityId: "opp-local" });
			const opp = { id: "opp-local", externalId: "ext-opp" };
			const sink = makeSink({
				transcriptRepo: makeTranscriptRepo({ byExt: row }),
				opportunityRepo: makeOpportunityRepo({
					byId: opp as unknown as { id: string; externalId: string },
				}),
			});
			const canonical = await sink.findByExternalId("user-1", "ext-1");
			expect(canonical?.opportunityExternalId).toBe("ext-opp");
		});
	});

	describe("upsertByExternalId", () => {
		it("creates a new row when existing=null", async () => {
			const transcriptRepo = makeTranscriptRepo({ byExt: null });
			const transcripts = makeTranscriptService();
			const fields = makeFieldValueService();
			const fieldDefs = makeFieldDefRepo(["sentiment"]);
			const sink = makeSink({
				transcriptRepo,
				transcripts,
				fields,
				fieldDefs,
			});

			const record = makeCanonical({
				externalId: "ext-new",
				fields: { sentiment: "positive" },
			});
			const result = await sink.upsertByExternalId(
				"user-1",
				record,
				"fathom-mock-transcript",
			);
			expect(transcripts.create).toHaveBeenCalled();
			expect(transcripts.update).not.toHaveBeenCalled();
			expect(fields.upsertFieldsTransactional).toHaveBeenCalledWith(
				"transcript",
				expect.any(String),
				"user-1",
				{ sentiment: "positive" },
				expect.anything(),
			);
			expect(result.id).toBe("tx-new");
			expect(result.saved.fields).toEqual({ sentiment: "positive" });
		});

		it("updates an existing row when found", async () => {
			const existing = makeRow({ id: "tx-existing", externalId: "ext-1" });
			const transcripts = makeTranscriptService();
			const sink = makeSink({
				transcriptRepo: makeTranscriptRepo({ byExt: existing }),
				transcripts,
			});

			const record = makeCanonical({
				externalId: "ext-1",
				title: "Updated title",
			});
			await sink.upsertByExternalId(
				"user-1",
				record,
				"fathom-mock-transcript",
			);
			expect(transcripts.update).toHaveBeenCalledWith(
				"tx-existing",
				expect.objectContaining({ title: "Updated title" }),
				expect.anything(),
			);
			expect(transcripts.create).not.toHaveBeenCalled();
		});

		it("leaves opportunityId null when cross-domain FK target missing in DB", async () => {
			const transcripts = makeTranscriptService();
			const sink = makeSink({
				transcriptRepo: makeTranscriptRepo({ byExt: null }),
				transcripts,
				opportunityRepo: makeOpportunityRepo({ byExt: null }),
			});

			const record = makeCanonical({
				externalId: "ext-child",
				opportunityExternalId: "missing-opp",
			});
			await sink.upsertByExternalId(
				"user-1",
				record,
				"fathom-mock-transcript",
			);
			expect(transcripts.create).toHaveBeenCalledWith(
				expect.objectContaining({ opportunityId: null }),
				expect.anything(),
			);
		});

		it("rolls back the entity write when EAV upsert throws (tx atomicity)", async () => {
			const fields = {
				findMergedByEntity: mock(async () => ({})),
				upsertFieldsTransactional: mock(async () => {
					throw new Error("eav-write-failed");
				}),
			} as unknown as ReturnType<typeof makeFieldValueService>;
			const fieldDefs = makeFieldDefRepo(["sentiment"]);
			const sink = makeSink({
				transcriptRepo: makeTranscriptRepo({ byExt: null }),
				fields,
				fieldDefs,
			});

			const record = makeCanonical({
				externalId: "ext-x",
				fields: { sentiment: "positive" },
			});
			await expect(
				sink.upsertByExternalId(
					"user-1",
					record,
					"fathom-mock-transcript",
				),
			).rejects.toThrow("eav-write-failed");
			expect(fields.upsertFieldsTransactional).toHaveBeenCalled();
		});
	});

	describe("softDeleteByExternalId", () => {
		it("returns null when row absent", async () => {
			const transcripts = makeTranscriptService();
			const sink = makeSink({
				transcriptRepo: makeTranscriptRepo({ byExt: null }),
				transcripts,
			});
			expect(
				await sink.softDeleteByExternalId("user-1", "missing"),
			).toBeNull();
			expect(transcripts.delete).not.toHaveBeenCalled();
		});

		it("calls service.delete and returns id when row exists", async () => {
			const existing = makeRow({ id: "tx-1", externalId: "ext-1" });
			const transcripts = makeTranscriptService();
			const sink = makeSink({
				transcriptRepo: makeTranscriptRepo({ byExt: existing }),
				transcripts,
			});
			const result = await sink.softDeleteByExternalId("user-1", "ext-1");
			expect(result).toEqual({ id: "tx-1" });
			expect(transcripts.delete).toHaveBeenCalledWith("tx-1");
		});
	});
});
