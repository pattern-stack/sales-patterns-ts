import { Module } from '@nestjs/common';
import { DatabaseModule } from './shared/database/database.module';
import { CryptoModule } from './shared/crypto/crypto.module';
import { GENERATED_MODULES } from './generated/modules';
import { OpportunityContactsHandModule } from './modules/opportunity_contacts/opportunity_contacts.hand.module';
import { SearchModule } from './modules/search/search.module';
import { CrmModule } from './modules/crm/crm.module';
import { CrmSyncModule } from './modules/crm/sync/crm-sync.module';
import { EventsModule } from './shared/subsystems/events';
import { JobsDomainModule } from './shared/subsystems/jobs/jobs-domain.module';
import { BridgeModule } from './shared/subsystems/bridge';
import { ObservabilityModule } from './shared/observability/observability.module';

/**
 * AppModule — wires DatabaseModule (global) + the GENERATED_MODULES barrel
 * + SearchModule (filter-aware /search routes not yet in codegen)
 * + OpportunityContactsHandModule (write routes; opportunity_contact has no
 * generated POST/PATCH/DELETE because it lacks eav:true and hand write
 * use-cases).
 *
 * DatabaseModule must come first — it provides the DRIZZLE token that every
 * generated repository depends on. SearchModule + OpportunityContactsHandModule
 * come BEFORE generated modules so their specific routes (e.g.
 * GET /accounts/search) are matched ahead of generated `:id` catch-alls.
 */
@Module({
  imports: [
    DatabaseModule,
    CryptoModule,
    EventsModule.forRoot({ backend: 'drizzle', multiTenant: true }),
    JobsDomainModule.forRoot({ backend: 'drizzle', multiTenant: true }),
    BridgeModule.forRoot({ backend: 'drizzle', multiTenant: true }),
    ObservabilityModule,
    SearchModule,
    OpportunityContactsHandModule,
    ...GENERATED_MODULES,
    CrmModule,
    CrmSyncModule,
  ],
})
export class AppModule {}
