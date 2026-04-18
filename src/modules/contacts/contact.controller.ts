import { Controller, Get, Post, Patch, Delete, Body, Param } from '@nestjs/common';
import { FindContactByIdUseCase } from './use-cases/find-contact-by-id.use-case';
import { ListContactsUseCase } from './use-cases/list-contacts.use-case';
import { FindContactByIdWithFieldsUseCase } from './use-cases/find-contact-by-id-with-fields.use-case';
import { ListContactsWithFieldsUseCase } from './use-cases/list-contacts-with-fields.use-case';
import { CreateContactUseCase } from './use-cases/create-contact.use-case';
import { UpdateContactUseCase } from './use-cases/update-contact.use-case';
import { DeleteContactUseCase } from './use-cases/delete-contact.use-case';
import type { CreateContactDto } from './dto/create-contact.dto';
import type { UpdateContactDto } from './dto/update-contact.dto';
import type { Contact } from './contact.entity';

@Controller('contacts')
export class ContactController {
  constructor(
    // All routes go through use cases (ADR-003 — no controller → service shortcuts)
    private readonly findByIdUseCase: FindContactByIdUseCase,
    private readonly listUseCase: ListContactsUseCase,
    private readonly findByIdWithFieldsUseCase: FindContactByIdWithFieldsUseCase,
    private readonly listWithFieldsUseCase: ListContactsWithFieldsUseCase,
    private readonly createUseCase: CreateContactUseCase,
    private readonly updateUseCase: UpdateContactUseCase,
    private readonly deleteUseCase: DeleteContactUseCase,
  ) {}

  @Get()
  async getAll(): Promise<Contact[]> {
    return this.listUseCase.execute();
  }

  @Get('with-fields')
  async getAllWithFields(): Promise<Array<Contact & { fields: Record<string, unknown> }>> {
    return this.listWithFieldsUseCase.execute();
  }

  @Get(':id')
  async getById(@Param('id') id: string): Promise<Contact | null> {
    return this.findByIdUseCase.execute(id);
  }

  @Get(':id/with-fields')
  async getByIdWithFields(
    @Param('id') id: string,
  ): Promise<(Contact & { fields: Record<string, unknown> }) | null> {
    return this.findByIdWithFieldsUseCase.execute(id);
  }


  @Post()
  async create(@Body() dto: CreateContactDto): Promise<Contact> {
    return this.createUseCase.execute(dto);
  }

  @Patch(':id')
  async update(
    @Param('id') id: string,
    @Body() dto: UpdateContactDto,
  ): Promise<Contact | null> {
    return this.updateUseCase.execute(id, dto);
  }

  @Delete(':id')
  async remove(@Param('id') id: string): Promise<Contact | null> {
    return this.deleteUseCase.execute(id);
  }

}
