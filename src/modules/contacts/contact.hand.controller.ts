import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { z } from 'zod';
import { CreateContactSchema, type CreateContactDto } from './dto/create-contact.dto';
import { UpdateContactSchema, type UpdateContactDto } from './dto/update-contact.dto';
import { CreateContactUseCase } from './use-cases/create-contact.use-case';
import { UpdateContactUseCase } from './use-cases/update-contact.use-case';
import { DeleteContactUseCase } from './use-cases/delete-contact.use-case';
import { SearchContactsUseCase } from './use-cases/search-contacts.use-case';
import { FindContactWithFieldsUseCase } from './use-cases/find-contact-with-fields.use-case';
import { ListContactsWithFieldsUseCase } from './use-cases/list-contacts-with-fields.use-case';
import { PaginationSchema } from '@shared/http/pagination';

const ContactFiltersSchema = z.object({
  userId: z.string().uuid().optional(),
  accountId: z.string().uuid().optional(),
  email: z.string().email().optional(),
}).merge(PaginationSchema);

function parseOrThrow<S extends z.ZodTypeAny>(schema: S, input: unknown): z.infer<S> {
  const result = schema.safeParse(input);
  if (!result.success) throw new BadRequestException(result.error.flatten());
  return result.data;
}

@Controller('contacts')
export class ContactHandController {
  constructor(
    private readonly createUseCase: CreateContactUseCase,
    private readonly updateUseCase: UpdateContactUseCase,
    private readonly deleteUseCase: DeleteContactUseCase,
    private readonly searchUseCase: SearchContactsUseCase,
    private readonly findWithFields: FindContactWithFieldsUseCase,
    private readonly listWithFields: ListContactsWithFieldsUseCase,
  ) {}

  @Get('search')
  search(@Query() query: Record<string, unknown>) {
    return this.searchUseCase.execute(parseOrThrow(ContactFiltersSchema, query));
  }

  @Get('with-fields')
  listWithFieldsRoute(@Query() query: Record<string, unknown>) {
    return this.listWithFields.execute(parseOrThrow(ContactFiltersSchema, query));
  }

  @Get(':id/with-fields')
  async getWithFields(@Param('id', new ParseUUIDPipe()) id: string) {
    const result = await this.findWithFields.execute(id);
    if (!result) throw new NotFoundException(`Contact ${id} not found`);
    return result;
  }

  @Post()
  create(@Body() body: unknown) {
    const parsed: CreateContactDto = parseOrThrow(CreateContactSchema, body);
    return this.createUseCase.execute(parsed);
  }

  @Patch(':id')
  update(@Param('id', new ParseUUIDPipe()) id: string, @Body() body: unknown) {
    const parsed: UpdateContactDto = parseOrThrow(UpdateContactSchema, body);
    return this.updateUseCase.execute(id, parsed);
  }

  @Delete(':id')
  @HttpCode(204)
  async delete(@Param('id', new ParseUUIDPipe()) id: string): Promise<void> {
    await this.deleteUseCase.execute(id);
  }
}
