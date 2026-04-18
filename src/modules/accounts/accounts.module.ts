import { Module } from '@nestjs/common';
import { DatabaseModule } from '@shared/database/database.module';
// import { AccountsModule } from '../accounts/accounts.module';
import { FieldValuesModule } from '../field_values/field_values.module';

import { AccountRepository } from './account.repository';
import { AccountService } from './account.service';
import { AccountController } from './account.controller';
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
  exports: [AccountService],  // Only service is exported (ADR-002)
})
export class AccountsModule {}
