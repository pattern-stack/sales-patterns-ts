/**
 * HAND-EXTENDED GENERATED FILE
 *
 * Codegen generates this module. Hand-added: AccountRepository to exports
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

import { AccountRepository } from './account.repository';
import { AccountService } from './account.service';
import { AccountController } from './account.controller';
// OPENAPI-2: Zod schemas registered with OpenApiRegistry at module init.
import { CreateAccountSchema } from './dto/create-account.dto';
import { UpdateAccountSchema } from './dto/update-account.dto';
import { AccountOutputSchema } from './dto/account-output.dto';
import { FindAccountByIdUseCase } from './use-cases/find-account-by-id.use-case';
import { ListAccountsUseCase } from './use-cases/list-accounts.use-case';
import { FindAccountByIdWithFieldsUseCase } from './use-cases/find-account-by-id-with-fields.use-case';
import { ListAccountsWithFieldsUseCase } from './use-cases/list-accounts-with-fields.use-case';
import { CreateAccountUseCase } from './use-cases/create-account.use-case';
import { UpdateAccountUseCase } from './use-cases/update-account.use-case';
import { DeleteAccountUseCase } from './use-cases/delete-account.use-case';
import { declarativeQueryClasses } from './use-cases/declarative-queries';

@Module({
  imports: [
    DatabaseModule,
    FieldValuesModule,
    // TODO: Add subsystem modules as needed (EventsSubsystemModule, IntegrationsSubsystemModule, etc.)
    // Cross-domain modules from relationships:
    // AccountsModule,
  ],
  controllers: [AccountController],
  providers: [
    AccountRepository,
    AccountService,
    FindAccountByIdUseCase,
    ListAccountsUseCase,
    FindAccountByIdWithFieldsUseCase,
    ListAccountsWithFieldsUseCase,
    CreateAccountUseCase,
    UpdateAccountUseCase,
    DeleteAccountUseCase,
    ...declarativeQueryClasses,
  ],
  // AccountRepository is also exported: CrmModule composes repositories
  // directly (tracked follow-up to narrow to service-only per ADR-002).
  exports: [AccountService, AccountRepository],
})
export class AccountsModule implements OnModuleInit {
  // OPENAPI-2: register this entity's Zod schemas with the shared
  // OpenApiRegistry at module init. OPENAPI-4 awaits `build()` at boot
  // to emit the full /docs-json document.
  constructor(
    @Inject(OPENAPI_REGISTRY) private readonly openApi: OpenApiRegistry,
  ) {}

  onModuleInit(): void {
    this.openApi.registerSchema('CreateAccountDto', CreateAccountSchema);
    this.openApi.registerSchema('UpdateAccountDto', UpdateAccountSchema);
    // CLP pipeline names the response schema <Entity>OutputDto (matches
    // classNames.outputDto); the OPENAPI-2 spec sketch uses "ResponseDto"
    // but existing CLP code already publishes OutputDto everywhere, so we
    // keep consistency. OPENAPI-3 decorators reference the same name.
    this.openApi.registerSchema('AccountOutputDto', AccountOutputSchema);
  }
}
