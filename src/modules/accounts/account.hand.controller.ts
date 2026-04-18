import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { z } from 'zod';
import { CreateAccountSchema, type CreateAccountDto } from './dto/create-account.dto';
import { UpdateAccountSchema, type UpdateAccountDto } from './dto/update-account.dto';
import { CreateAccountUseCase } from './use-cases/create-account.use-case';
import { UpdateAccountUseCase } from './use-cases/update-account.use-case';
import { DeleteAccountUseCase } from './use-cases/delete-account.use-case';
import { SearchAccountsUseCase } from './use-cases/search-accounts.use-case';
import { FindAccountWithFieldsUseCase } from './use-cases/find-account-with-fields.use-case';
import { ListAccountsWithFieldsUseCase } from './use-cases/list-accounts-with-fields.use-case';
import { PaginationSchema } from '@shared/http/pagination';

const AccountFiltersSchema = z.object({
  userId: z.string().uuid().optional(),
  provider: z.string().optional(),
  isVisible: z.coerce.boolean().optional(),
  search: z.string().optional(),
}).merge(PaginationSchema);

function parseOrThrow<S extends z.ZodTypeAny>(schema: S, input: unknown): z.infer<S> {
  const result = schema.safeParse(input);
  if (!result.success) {
    throw new BadRequestException(result.error.flatten());
  }
  return result.data;
}

@Controller('accounts')
export class AccountHandController {
  constructor(
    private readonly createUseCase: CreateAccountUseCase,
    private readonly updateUseCase: UpdateAccountUseCase,
    private readonly deleteUseCase: DeleteAccountUseCase,
    private readonly searchUseCase: SearchAccountsUseCase,
    private readonly findWithFields: FindAccountWithFieldsUseCase,
    private readonly listWithFields: ListAccountsWithFieldsUseCase,
  ) {}

  @Get('search')
  async search(@Query() query: Record<string, unknown>) {
    const parsed = parseOrThrow(AccountFiltersSchema, query);
    return this.searchUseCase.execute(parsed);
  }

  @Get('with-fields')
  async listWithFieldsRoute(@Query() query: Record<string, unknown>) {
    const parsed = parseOrThrow(AccountFiltersSchema, query);
    return this.listWithFields.execute(parsed);
  }

  @Get(':id/with-fields')
  async getWithFields(@Param('id', new ParseUUIDPipe()) id: string) {
    const result = await this.findWithFields.execute(id);
    if (!result) throw new BadRequestException(`Account ${id} not found`);
    return result;
  }

  @Post()
  async create(@Body() body: unknown) {
    const parsed: CreateAccountDto = parseOrThrow(CreateAccountSchema, body);
    return this.createUseCase.execute(parsed);
  }

  @Patch(':id')
  async update(@Param('id', new ParseUUIDPipe()) id: string, @Body() body: unknown) {
    const parsed: UpdateAccountDto = parseOrThrow(UpdateAccountSchema, body);
    return this.updateUseCase.execute(id, parsed);
  }

  @Delete(':id')
  @HttpCode(204)
  async delete(@Param('id', new ParseUUIDPipe()) id: string): Promise<void> {
    await this.deleteUseCase.execute(id);
  }
}
