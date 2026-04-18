import { Module } from '@nestjs/common';
import { DatabaseModule } from '@shared/database/database.module';

import { OpportunityContactRepository } from './opportunity_contact.repository';
import { OpportunityContactService } from './opportunity_contact.service';
import { OpportunityContactController } from './opportunity_contact.controller';
import { FindOpportunityContactByIdUseCase } from './use-cases/find-opportunity_contact-by-id.use-case';
import { ListOpportunityContactsUseCase } from './use-cases/list-opportunity_contacts.use-case';
import { declarativeQueryClasses } from './use-cases/declarative-queries';

@Module({
  imports: [
    DatabaseModule,
    // TODO: Add subsystem modules as needed (EventsSubsystemModule, etc.)
  ],
  controllers: [OpportunityContactController],
  providers: [
    OpportunityContactRepository,
    OpportunityContactService,
    FindOpportunityContactByIdUseCase,
    ListOpportunityContactsUseCase,
    ...declarativeQueryClasses,
    // TODO: Register hand-written use cases here
  ],
  exports: [OpportunityContactService],  // Only service is exported (ADR-002)
})
export class OpportunityContactsModule {}
