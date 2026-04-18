import { Module } from '@nestjs/common';
import { ContactsModule } from './contacts.module';
import { FieldValuesModule } from '@modules/field_values/field_values.module';
import { FieldDefinitionsModule } from '@modules/field_definitions/field_definitions.module';
import { ContactHandController } from './contact.hand.controller';
import { CreateContactUseCase } from './use-cases/create-contact.use-case';
import { UpdateContactUseCase } from './use-cases/update-contact.use-case';
import { DeleteContactUseCase } from './use-cases/delete-contact.use-case';
import { SearchContactsUseCase } from './use-cases/search-contacts.use-case';
import { FindContactWithFieldsUseCase } from './use-cases/find-contact-with-fields.use-case';
import { ListContactsWithFieldsUseCase } from './use-cases/list-contacts-with-fields.use-case';

@Module({
  imports: [ContactsModule, FieldValuesModule, FieldDefinitionsModule],
  controllers: [ContactHandController],
  providers: [
    CreateContactUseCase,
    UpdateContactUseCase,
    DeleteContactUseCase,
    SearchContactsUseCase,
    FindContactWithFieldsUseCase,
    ListContactsWithFieldsUseCase,
  ],
})
export class ContactsHandModule {}
