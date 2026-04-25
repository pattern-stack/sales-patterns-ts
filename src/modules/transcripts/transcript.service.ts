/**
 * SCAFFOLDING STUB — DELETE AFTER `pts codegen entity new transcript`.
 *
 * Hand-authored to keep tsc clean for the sync-subsystem demo. Codegen
 * replaces this with the full WithAnalytics(ActivityEntityService<…>) shape
 * plus paired EAV reads (findByIdWithFields / listWithFields) per the
 * `eav: true` flag in `entities/transcript.yaml`.
 *
 * Only the surface the TranscriptSink calls is provided here — inherited
 * `create / update / delete` (from BaseService) + a constructor that wires
 * the repo. The sink doesn't use the EAV paired reads (it goes through
 * FieldValueService directly).
 */

import { Inject, Injectable, Optional } from "@nestjs/common";
import { ActivityEntityService } from "@shared/base-classes/activity-entity-service";
import type { IEventBus } from "@shared/subsystems/events/event-bus.protocol";
import { WithAnalytics } from "@shared/base-classes/with-analytics";
import { EVENT_BUS } from "@shared/constants/tokens";
import { TranscriptRepository } from "./transcript.repository";
import type { Transcript } from "./transcript.entity";

@Injectable()
export class TranscriptService extends WithAnalytics(
	ActivityEntityService<TranscriptRepository, Transcript>,
) {
	protected override readonly entityName = "transcript";

	@Optional()
	@Inject(EVENT_BUS)
	protected override eventBus: IEventBus | undefined = undefined;

	constructor(protected override readonly repository: TranscriptRepository) {
		super(repository);
	}
}
