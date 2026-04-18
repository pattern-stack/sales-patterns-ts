import { Module } from '@nestjs/common';
import { DatabaseModule } from '@shared/database/database.module';
// import { AccountsModule } from '../accounts/accounts.module';

import { ContactRepository } from './contact.repository';
import { ContactService } from './contact.service';
import { ContactController } from './contact.controller';
import { FindContactByIdUseCase } from './use-cases/find-contact-by-id.use-case';
import { ListContactsUseCase } from './use-cases/list-contacts.use-case';
import { declarativeQueryClasses } from './use-cases/declarative-queries';

@Module({
  imports: [
    DatabaseModule,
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
    ...declarativeQueryClasses,
    // TODO: Register hand-written use cases here
  ],
  exports: [ContactService],  // Only service is exported (ADR-002)
})
export class ContactsModule {}
