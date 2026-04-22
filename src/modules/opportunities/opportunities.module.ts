/**
 * HAND-EXTENDED GENERATED FILE
 *
 * Codegen generates this module. Hand-added: OpportunityRepository to exports
 * so CrmModule can compose it directly. Narrowing to service-only per
 * ADR-002 requires refactoring CrmModule first (tracked follow-up).
 *
 * OpenAPI port (OPENAPI-2): added OnModuleInit + OPENAPI_REGISTRY injection
 * to register Zod DTOs at module init. Hand-extension (exports) preserved.
 *
 * See: docs/hand-extended-generated-files.md
 */
import { Inject, Module, type OnModuleInit } from '@nestjs/common';
import { OPENAPI_REGISTRY, type OpenApiRegistry } from '@shared/openapi';
import { DatabaseModule } from '@shared/database/database.module';
// import { AccountsModule } from '../accounts/accounts.module';
import { FieldValuesModule } from '../field_values/field_values.module';

import { OpportunityRepository } from './opportunity.repository';
import { OpportunityService } from './opportunity.service';
import { OpportunityController } from './opportunity.controller';
// OPENAPI-2: Zod schemas registered with OpenApiRegistry at module init.
import { CreateOpportunitySchema } from './dto/create-opportunity.dto';
import { UpdateOpportunitySchema } from './dto/update-opportunity.dto';
import { OpportunityOutputSchema } from './dto/opportunity-output.dto';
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
  // OpportunityRepository is also exported: CrmModule composes repositories
  // directly (tracked follow-up to narrow to service-only per ADR-002).
  exports: [OpportunityService, OpportunityRepository],
})
export class OpportunitiesModule implements OnModuleInit {
  // OPENAPI-2: register this entity's Zod schemas with the shared
  // OpenApiRegistry at module init. OPENAPI-4 awaits `build()` at boot
  // to emit the full /docs-json document.
  constructor(
    @Inject(OPENAPI_REGISTRY) private readonly openApi: OpenApiRegistry,
  ) {}

  onModuleInit(): void {
    this.openApi.registerSchema('CreateOpportunityDto', CreateOpportunitySchema);
    this.openApi.registerSchema('UpdateOpportunityDto', UpdateOpportunitySchema);
    // CLP pipeline names the response schema <Entity>OutputDto (matches
    // classNames.outputDto); the OPENAPI-2 spec sketch uses "ResponseDto"
    // but existing CLP code already publishes OutputDto everywhere, so we
    // keep consistency. OPENAPI-3 decorators reference the same name.
    this.openApi.registerSchema('OpportunityOutputDto', OpportunityOutputSchema);
  }
}
