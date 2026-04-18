import { Module } from '@nestjs/common';
import { DatabaseModule } from './shared/database/database.module';
import { GENERATED_MODULES } from './generated/modules';
import { AccountsHandModule } from './modules/accounts/accounts.hand.module';
import { ContactsHandModule } from './modules/contacts/contacts.hand.module';
import { OpportunitiesHandModule } from './modules/opportunities/opportunities.hand.module';
import { OpportunityContactsHandModule } from './modules/opportunity_contacts/opportunity_contacts.hand.module';

/**
 * AppModule — wires DatabaseModule (global) + the GENERATED_MODULES barrel
 * + hand-authored companion modules that layer write routes, filtered search,
 * and EAV-merged reads onto the codegen output.
 *
 * DatabaseModule must come first — it provides the DRIZZLE token that every
 * generated repository depends on.
 */
@Module({
  imports: [
    DatabaseModule,
    // Hand modules come BEFORE generated modules so their specific routes
    // (e.g. GET /accounts/search, GET /opportunities/with-fields) are matched
    // ahead of the generated catch-all `:id` routes.
    AccountsHandModule,
    ContactsHandModule,
    OpportunitiesHandModule,
    OpportunityContactsHandModule,
    ...GENERATED_MODULES,
  ],
})
export class AppModule {}
