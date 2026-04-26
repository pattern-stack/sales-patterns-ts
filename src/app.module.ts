import { Module, Global } from '@nestjs/common';
import { DatabaseModule } from './shared/database/database.module';
import { CryptoModule } from './shared/crypto/crypto.module';
import { GENERATED_MODULES } from './generated/modules';
import { OpportunityContactsHandModule } from './modules/opportunity_contacts/opportunity_contacts.hand.module';
import { SearchModule } from './modules/search/search.module';
import { CrmModule } from './modules/crm/crm.module';
import { CrmSyncModule } from './modules/crm/sync/crm-sync.module';
import { EventsModule } from './shared/subsystems/events';
import { JobsDomainModule } from './shared/subsystems/jobs/jobs-domain.module';
import { OPENAPI_REGISTRY, OpenApiRegistry } from './shared/openapi';
import { BridgeModule } from './shared/subsystems/bridge';
import { ObservabilityModule } from '@pattern-stack/codegen/runtime/subsystems/observability/index';
import { DevStatusModule } from './shared/observability/dev-status.module';

/**
 * OpenApiModule — @Global() wrapper around the OPENAPI_REGISTRY singleton.
 *
 * OPENAPI-4: every generated entity module @Inject(OPENAPI_REGISTRY) to
 * register its Zod DTOs at onModuleInit (OPENAPI-2). NestJS's DI scoping
 * means providers declared in AppModule are NOT automatically visible
 * inside imported feature modules. Making the provider module @Global()
 * broadcasts the token to every module in the application graph.
 */
@Global()
@Module({
  providers: [{ provide: OPENAPI_REGISTRY, useValue: new OpenApiRegistry() }],
  exports: [OPENAPI_REGISTRY],
})
class OpenApiModule {}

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
    // Upstream observability subsystem (ADR-008, 5th subsystem; #195).
    // `reporters.bridgeMetrics` opts into the 60s bridge_delivery log
    // sampler — relocated from this repo into @pattern-stack/codegen.
    ObservabilityModule.forRoot({
      reporters: {
        bridgeMetrics: {
          enabled: true,
          intervalMs: 60_000,
          windowHours: 1,
        },
      },
    }),
    // Local HTTP glue for /dev/status (dealbrain-specific route + shape).
    DevStatusModule,
    SearchModule,
    OpportunityContactsHandModule,
    OpenApiModule,
    ...GENERATED_MODULES,
    CrmModule,
    CrmSyncModule,
  ],
})
export class AppModule {}
