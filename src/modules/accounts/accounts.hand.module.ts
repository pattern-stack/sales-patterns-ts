import { Module } from '@nestjs/common';
import { AccountsModule } from './accounts.module';
import { FieldValuesModule } from '@modules/field_values/field_values.module';
import { FieldDefinitionsModule } from '@modules/field_definitions/field_definitions.module';
import { AccountHandController } from './account.hand.controller';
import { CreateAccountUseCase } from './use-cases/create-account.use-case';
import { UpdateAccountUseCase } from './use-cases/update-account.use-case';
import { DeleteAccountUseCase } from './use-cases/delete-account.use-case';
import { SearchAccountsUseCase } from './use-cases/search-accounts.use-case';
import { FindAccountWithFieldsUseCase } from './use-cases/find-account-with-fields.use-case';
import { ListAccountsWithFieldsUseCase } from './use-cases/list-accounts-with-fields.use-case';

/**
 * Hand-authored companion to the generated AccountsModule.
 * Registers write routes, filtered search, and EAV-merged reads without
 * touching the codegen output.
 */
@Module({
  imports: [AccountsModule, FieldValuesModule, FieldDefinitionsModule],
  controllers: [AccountHandController],
  providers: [
    CreateAccountUseCase,
    UpdateAccountUseCase,
    DeleteAccountUseCase,
    SearchAccountsUseCase,
    FindAccountWithFieldsUseCase,
    ListAccountsWithFieldsUseCase,
  ],
})
export class AccountsHandModule {}
