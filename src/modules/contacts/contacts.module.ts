import { Module } from '@nestjs/common';
import { DatabaseModule } from '@shared/database/database.module';
// import { AccountsModule } from '../accounts/accounts.module';
import { FieldValuesModule } from '../field_values/field_values.module';

import { ContactRepository } from './contact.repository';
import { ContactService } from './contact.service';
import { ContactController } from './contact.controller';
import { FindContactByIdUseCase } from './use-cases/find-contact-by-id.use-case';
import { ListContactsUseCase } from './use-cases/list-contacts.use-case';
import { FindContactByIdWithFieldsUseCase } from './use-cases/find-contact-by-id-with-fields.use-case';
import { ListContactsWithFieldsUseCase } from './use-cases/list-contacts-with-fields.use-case';
import { CreateContactUseCase } from './use-cases/create-contact.use-case';
import { UpdateContactUseCase } from './use-cases/update-contact.use-case';
import { DeleteContactUseCase } from './use-cases/delete-contact.use-case';
import { declarativeQueryClasses } from './use-cases/declarative-queries';

@Module({
  imports: [
    DatabaseModule,
    FieldValuesModule,
    // TODO: Add subsystem modules as needed (EventsSubsystemModule, IntegrationsSubsystemModule, etc.)
    // Cross-domain modules from relationships:
    // AccountsModule,
  ],
  controllers: [ContactController],
  providers: [
    ContactRepository,
    ContactService,
    FindContactByIdUseCase,
    ListContactsUseCase,
    FindContactByIdWithFieldsUseCase,
    ListContactsWithFieldsUseCase,
    CreateContactUseCase,
    UpdateContactUseCase,
    DeleteContactUseCase,
    ...declarativeQueryClasses,
  ],
  exports: [ContactService],  // Only service is exported (ADR-002)
})
export class ContactsModule {}
