import { Module } from '@nestjs/common';
import { OpportunityContactsModule } from './opportunity_contacts.module';
import { OpportunityContactHandController } from './opportunity_contact.hand.controller';
import { CreateOpportunityContactUseCase } from './use-cases/create-opportunity_contact.use-case';
import { UpdateOpportunityContactUseCase } from './use-cases/update-opportunity_contact.use-case';
import { DeleteOpportunityContactUseCase } from './use-cases/delete-opportunity_contact.use-case';
import { SearchOpportunityContactsUseCase } from './use-cases/search-opportunity_contacts.use-case';

/**
 * NOTE: The opportunity_contacts junction uses a hand-authored route base
 * of `/opportunity-contacts` (kebab-case) to distinguish it from the
 * generated underscore-named controller and avoid route collisions.
 */
@Module({
  imports: [OpportunityContactsModule],
  controllers: [OpportunityContactHandController],
  providers: [
    CreateOpportunityContactUseCase,
    UpdateOpportunityContactUseCase,
    DeleteOpportunityContactUseCase,
    SearchOpportunityContactsUseCase,
  ],
})
export class OpportunityContactsHandModule {}
