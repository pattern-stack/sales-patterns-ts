import { Inject, Injectable, Optional } from "@nestjs/common";
import { MetadataEntityService } from "@shared/base-classes/metadata-entity-service";
import { WithAnalytics } from "@shared/base-classes/with-analytics";
import { EVENT_BUS } from "@shared/constants/tokens";
import type { FieldDefinition } from "./field_definition.entity";
import { FieldDefinitionRepository } from "./field_definition.repository";

@Injectable()
export class FieldDefinitionService extends WithAnalytics(
	MetadataEntityService<FieldDefinitionRepository, FieldDefinition>,
) {
	protected override readonly entityName = "field_definition";

	/** Injected by NestJS when EventsModule is registered. */
	@Optional()
	@Inject(EVENT_BUS)
	protected override eventBus: any = undefined;

	constructor(protected readonly repository: FieldDefinitionRepository) {
		super(repository);
	}

	// Lifecycle events (created/updated/deleted + per-field changes) are emitted
	// automatically by BaseService when the events subsystem is installed.
	//
	// Inherited from MetadataEntityService:
	//   findById, findByIds, list, count, exists, create, update, delete
	//   findByEntityIdAndType, listByEntityId, listHistoryByEntityId

	async findByUserIdAndEntityType(
		userId: string,
		entityType: "opportunity" | "account" | "contact",
	): Promise<FieldDefinition[]> {
		return this.repository.findByUserIdAndEntityType(userId, entityType);
	}
}
