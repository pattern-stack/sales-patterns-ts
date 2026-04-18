import { Injectable, Inject, Optional } from '@nestjs/common';
import { WithAnalytics } from '@shared/base-classes/with-analytics';
import { EVENT_BUS } from '@shared/constants/tokens';
import { MetadataEntityService } from '@shared/base-classes/metadata-entity-service';
import { FieldValueRepository } from './field_value.repository';
import type { FieldValue } from './field_value.entity';

@Injectable()
export class FieldValueService extends WithAnalytics(
  MetadataEntityService<FieldValueRepository, FieldValue>,
) {
  protected override readonly entityName = 'field_value';

  /** Injected by NestJS when EventsModule is registered. */
  @Optional() @Inject(EVENT_BUS)
  protected override eventBus: any = undefined;

  constructor(protected readonly repository: FieldValueRepository) {
    super(repository);
  }

  // Lifecycle events (created/updated/deleted + per-field changes) are emitted
  // automatically by BaseService when the events subsystem is installed.
  //
  // Inherited from MetadataEntityService:
  //   findById, findByIds, list, count, exists, create, update, delete
  //   findByEntityIdAndType, listByEntityId, listHistoryByEntityId
}
