import { Module } from '@nestjs/common';
import { DatabaseModule } from '@shared/database/database.module';
// import { AccountsModule } from '../accounts/accounts.module';

import { AccountRepository } from './account.repository';
import { AccountService } from './account.service';
import { AccountController } from './account.controller';
import { FindAccountByIdUseCase } from './use-cases/find-account-by-id.use-case';
import { ListAccountsUseCase } from './use-cases/list-accounts.use-case';
import { declarativeQueryClasses } from './use-cases/declarative-queries';

@Module({
  imports: [
    DatabaseModule,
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
    ...declarativeQueryClasses,
    // TODO: Register hand-written use cases here
  ],
  exports: [AccountService],  // Only service is exported (ADR-002)
})
export class AccountsModule {}
