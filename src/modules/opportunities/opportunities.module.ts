import { Module } from '@nestjs/common';
import { DatabaseModule } from '@shared/database/database.module';
// import { AccountsModule } from '../accounts/accounts.module';

import { OpportunityRepository } from './opportunity.repository';
import { OpportunityService } from './opportunity.service';
import { OpportunityController } from './opportunity.controller';
import { FindOpportunityByIdUseCase } from './use-cases/find-opportunity-by-id.use-case';
import { ListOpportunitiesUseCase } from './use-cases/list-opportunities.use-case';
import { declarativeQueryClasses } from './use-cases/declarative-queries';

@Module({
  imports: [
    DatabaseModule,
    // TODO: Add subsystem modules as needed (EventsSubsystemModule, IntegrationsSubsystemModule, etc.)
    // Cross-domain modules from relationships:
    // AccountsModule,
  ],
  controllers: [OpportunityController],
  providers: [
    OpportunityRepository,
    OpportunityService,
    FindOpportunityByIdUseCase,
    ListOpportunitiesUseCase,
    ...declarativeQueryClasses,
    // TODO: Register hand-written use cases here
  ],
  exports: [OpportunityService],  // Only service is exported (ADR-002)
})
export class OpportunitiesModule {}
