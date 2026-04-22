/**
 * HAND-EXTENDED GENERATED FILE
 *
 * Codegen generates this module. Hand-added: ContactRepository to exports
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

import { ContactRepository } from './contact.repository';
import { ContactService } from './contact.service';
import { ContactController } from './contact.controller';
// OPENAPI-2: Zod schemas registered with OpenApiRegistry at module init.
import { CreateContactSchema } from './dto/create-contact.dto';
import { UpdateContactSchema } from './dto/update-contact.dto';
import { ContactOutputSchema } from './dto/contact-output.dto';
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
  // ContactRepository is also exported: CrmModule composes repositories
  // directly (tracked follow-up to narrow to service-only per ADR-002).
  exports: [ContactService, ContactRepository],
})
export class ContactsModule implements OnModuleInit {
  // OPENAPI-2: register this entity's Zod schemas with the shared
  // OpenApiRegistry at module init. OPENAPI-4 awaits `build()` at boot
  // to emit the full /docs-json document.
  constructor(
    @Inject(OPENAPI_REGISTRY) private readonly openApi: OpenApiRegistry,
  ) {}

  onModuleInit(): void {
    this.openApi.registerSchema('CreateContactDto', CreateContactSchema);
    this.openApi.registerSchema('UpdateContactDto', UpdateContactSchema);
    // CLP pipeline names the response schema <Entity>OutputDto (matches
    // classNames.outputDto); the OPENAPI-2 spec sketch uses "ResponseDto"
    // but existing CLP code already publishes OutputDto everywhere, so we
    // keep consistency. OPENAPI-3 decorators reference the same name.
    this.openApi.registerSchema('ContactOutputDto', ContactOutputSchema);
  }
}
