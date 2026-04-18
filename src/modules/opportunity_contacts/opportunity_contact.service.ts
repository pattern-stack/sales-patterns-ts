import { Injectable, Inject, Optional } from '@nestjs/common';
import { WithAnalytics } from '@shared/base-classes/with-analytics';
import { EVENT_BUS } from '@shared/constants/tokens';
import { BaseService } from '@shared/base-classes/base-service';
import { OpportunityContactRepository } from './opportunity_contact.repository';
import type { OpportunityContact } from './opportunity_contact.entity';

@Injectable()
export class OpportunityContactService extends WithAnalytics(
  BaseService<OpportunityContactRepository, OpportunityContact>,
) {
  protected override readonly entityName = 'opportunity_contact';

  /** Injected by NestJS when EventsModule is registered. */
  @Optional() @Inject(EVENT_BUS)
  protected override eventBus: any = undefined;

  constructor(protected readonly repository: OpportunityContactRepository) {
    super(repository);
  }

  // Lifecycle events (created/updated/deleted + per-field changes) are emitted
  // automatically by BaseService when the events subsystem is installed.
  //
  // Inherited from BaseService:
  //   findById, findByIds, list, count, exists, create, update, delete
}
