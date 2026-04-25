/**
 * SCAFFOLDING STUB — DELETE AFTER `pts codegen entity new transcript`.
 *
 * Hand-authored to keep tsc clean for the sync-subsystem demo. Codegen
 * replaces this with the full ActivityEntityRepository extension + every
 * declarative `queries:` method.
 *
 * Only the methods the TranscriptSink references are exposed; everything
 * else lands when codegen runs. The orchestrator deletes this file as
 * part of the "run codegen" step.
 *
 * Mirror of `account.repository.ts:40-50` for the by-(user, external_id)
 * uniqueness query — same shape codegen will emit.
 */

import { Inject, Injectable } from "@nestjs/common";
import { and, eq } from "drizzle-orm";
import { DRIZZLE } from "@shared/constants/tokens";
import type { DrizzleClient } from "@shared/types/drizzle";
import { ActivityEntityRepository } from "@shared/base-classes/activity-entity-repository";
import type { BehaviorConfig } from "@shared/base-classes/base-repository";
import { transcripts, type Transcript } from "./transcript.entity";

@Injectable()
export class TranscriptRepository extends ActivityEntityRepository<Transcript> {
	readonly table = transcripts;

	protected override readonly behaviors: BehaviorConfig = {
		timestamps: true,
		softDelete: true,
		userTracking: true,
	};

	constructor(@Inject(DRIZZLE) db: DrizzleClient) {
		super(db);
	}

	/**
	 * Mirror of `OpportunityRepository.findByUserIdAndExternalId` — the
	 * by-(user, external_id) unique-query codegen emits from
	 * `entities/transcript.yaml:queries`. The sink uses it as the lookup
	 * for `findByExternalId` and `upsertByExternalId`.
	 */
	async findByUserIdAndExternalId(
		userId: string,
		externalId: string,
	): Promise<Transcript | null> {
		const rows = await this.baseQuery()
			.where(
				and(
					eq(this.table["userId"], userId),
					eq(this.table["externalId"], externalId),
				),
			)
			.limit(1);
		return (rows[0] as Transcript) ?? null;
	}
}
