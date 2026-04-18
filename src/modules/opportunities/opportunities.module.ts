import { Module } from '@nestjs/common';
import { DatabaseModule } from '@shared/database/database.module';
// import { AccountsModule } from '../accounts/accounts.module';
import { FieldValuesModule } from '../field_values/field_values.module';

import { OpportunityRepository } from './opportunity.repository';
import { OpportunityService } from './opportunity.service';
import { OpportunityController } from './opportunity.controller';
import { FindOpportunityByIdUseCase } from './use-cases/find-opportunity-by-id.use-case';
import { ListOpportunitiesUseCase } from './use-cases/list-opportunities.use-case';
import { FindOpportunityByIdWithFieldsUseCase } from './use-cases/find-opportunity-by-id-with-fields.use-case';
import { ListOpportunitiesWithFieldsUseCase } from './use-cases/list-opportunities-with-fields.use-case';
import { CreateOpportunityUseCase } from './use-cases/create-opportunity.use-case';
import { UpdateOpportunityUseCase } from './use-cases/update-opportunity.use-case';
import { DeleteOpportunityUseCase } from './use-cases/delete-opportunity.use-case';
import { declarativeQueryClasses } from './use-cases/declarative-queries';

@Module({
  imports: [
    DatabaseModule,
    FieldValuesModule,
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
    FindOpportunityByIdWithFieldsUseCase,
    ListOpportunitiesWithFieldsUseCase,
    CreateOpportunityUseCase,
    UpdateOpportunityUseCase,
    DeleteOpportunityUseCase,
    ...declarativeQueryClasses,
  ],
  exports: [OpportunityService],  // Only service is exported (ADR-002)
})
export class OpportunitiesModule {}
