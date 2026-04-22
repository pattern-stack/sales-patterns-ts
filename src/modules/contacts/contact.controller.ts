import { Controller, Get, Post, Patch, Delete, Body, Headers, NotFoundException, Param, ParseUUIDPipe } from '@nestjs/common';
import { FindContactByIdUseCase } from './use-cases/find-contact-by-id.use-case';
import { ListContactsUseCase } from './use-cases/list-contacts.use-case';
import { FindContactByIdWithFieldsUseCase } from './use-cases/find-contact-by-id-with-fields.use-case';
import { ListContactsWithFieldsUseCase } from './use-cases/list-contacts-with-fields.use-case';
import { ZodValidationPipe } from '@shared/pipes/zod-validation.pipe';
import { CreateContactUseCase } from './use-cases/create-contact.use-case';
import { UpdateContactUseCase } from './use-cases/update-contact.use-case';
import { DeleteContactUseCase } from './use-cases/delete-contact.use-case';
import { CreateContactSchema } from './dto/create-contact.dto';
import type { CreateContactDto } from './dto/create-contact.dto';
import { UpdateContactSchema } from './dto/update-contact.dto';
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
  async getById(@Param('id', ParseUUIDPipe) id: string): Promise<Contact> {
    // Use case throws NotFoundException on null/undefined (D2)
    return this.findByIdUseCase.execute(id);
  }

  @Get(':id/with-fields')
  async getByIdWithFields(
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<Contact & { fields: Record<string, unknown> }> {
    const entity = await this.findByIdWithFieldsUseCase.execute(id);
    if (!entity) throw new NotFoundException(`Contact ${id} not found`);
    return entity;
  }


  @Post()
  async create(
    @Body(new ZodValidationPipe(CreateContactSchema)) dto: CreateContactDto,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
  ): Promise<Contact> {
    return this.createUseCase.execute(dto, { actor: { tenantId, userId } });
  }

  @Patch(':id')
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(UpdateContactSchema)) dto: UpdateContactDto,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
  ): Promise<Contact> {
    const entity = await this.updateUseCase.execute(id, dto, { actor: { tenantId, userId } });
    if (!entity) throw new NotFoundException(`Contact ${id} not found`);
    return entity;
  }

  @Delete(':id')
  async remove(
    @Param('id', ParseUUIDPipe) id: string,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
  ): Promise<void> {
    return this.deleteUseCase.execute(id, { actor: { tenantId, userId } });
  }

}
