/**
 * SearchModule — thin companion to the generated entity modules.
 *
 * Hosts filter-aware `GET /:entity/search` routes that codegen does not yet
 * emit. When upstream YAML grows filtered query generation (team-lead
 * task #16), this module + its controllers + search use-cases can be
 * deleted in a single regen.
 */
import { Module } from '@nestjs/common';
import { AccountsModule } from '../accounts/accounts.module';
import { ContactsModule } from '../contacts/contacts.module';
import { OpportunitiesModule } from '../opportunities/opportunities.module';
import { AccountSearchController } from '../accounts/account-search.controller';
import { ContactSearchController } from '../contacts/contact-search.controller';
import { OpportunitySearchController } from '../opportunities/opportunity-search.controller';
import { SearchAccountsUseCase } from '../accounts/use-cases/search-accounts.use-case';
import { SearchContactsUseCase } from '../contacts/use-cases/search-contacts.use-case';
import { SearchOpportunitiesUseCase } from '../opportunities/use-cases/search-opportunities.use-case';

@Module({
  imports: [AccountsModule, ContactsModule, OpportunitiesModule],
  controllers: [
    AccountSearchController,
    ContactSearchController,
    OpportunitySearchController,
  ],
  providers: [
    SearchAccountsUseCase,
    SearchContactsUseCase,
    SearchOpportunitiesUseCase,
  ],
})
export class SearchModule {}
