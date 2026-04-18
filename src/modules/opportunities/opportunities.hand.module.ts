import { Module } from '@nestjs/common';
import { OpportunitiesModule } from './opportunities.module';
import { FieldValuesModule } from '@modules/field_values/field_values.module';
import { FieldDefinitionsModule } from '@modules/field_definitions/field_definitions.module';
import { OpportunityHandController } from './opportunity.hand.controller';
import { CreateOpportunityUseCase } from './use-cases/create-opportunity.use-case';
import { UpdateOpportunityUseCase } from './use-cases/update-opportunity.use-case';
import { DeleteOpportunityUseCase } from './use-cases/delete-opportunity.use-case';
import { SearchOpportunitiesUseCase } from './use-cases/search-opportunities.use-case';
import { FindOpportunityWithFieldsUseCase } from './use-cases/find-opportunity-with-fields.use-case';
import { ListOpportunitiesWithFieldsUseCase } from './use-cases/list-opportunities-with-fields.use-case';

@Module({
  imports: [OpportunitiesModule, FieldValuesModule, FieldDefinitionsModule],
  controllers: [OpportunityHandController],
  providers: [
    CreateOpportunityUseCase,
    UpdateOpportunityUseCase,
    DeleteOpportunityUseCase,
    SearchOpportunitiesUseCase,
    FindOpportunityWithFieldsUseCase,
    ListOpportunitiesWithFieldsUseCase,
  ],
})
export class OpportunitiesHandModule {}
