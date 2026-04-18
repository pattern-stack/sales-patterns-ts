import { Controller, Get, Post, Patch, Delete, Body, Param } from '@nestjs/common';
import { FindAccountByIdUseCase } from './use-cases/find-account-by-id.use-case';
import { ListAccountsUseCase } from './use-cases/list-accounts.use-case';
import { FindAccountByIdWithFieldsUseCase } from './use-cases/find-account-by-id-with-fields.use-case';
import { ListAccountsWithFieldsUseCase } from './use-cases/list-accounts-with-fields.use-case';
import { CreateAccountUseCase } from './use-cases/create-account.use-case';
import { UpdateAccountUseCase } from './use-cases/update-account.use-case';
import { DeleteAccountUseCase } from './use-cases/delete-account.use-case';
import type { CreateAccountDto } from './dto/create-account.dto';
import type { UpdateAccountDto } from './dto/update-account.dto';
import type { Account } from './account.entity';

@Controller('accounts')
export class AccountController {
  constructor(
    // All routes go through use cases (ADR-003 — no controller → service shortcuts)
    private readonly findByIdUseCase: FindAccountByIdUseCase,
    private readonly listUseCase: ListAccountsUseCase,
    private readonly findByIdWithFieldsUseCase: FindAccountByIdWithFieldsUseCase,
    private readonly listWithFieldsUseCase: ListAccountsWithFieldsUseCase,
    private readonly createUseCase: CreateAccountUseCase,
    private readonly updateUseCase: UpdateAccountUseCase,
    private readonly deleteUseCase: DeleteAccountUseCase,
  ) {}

  @Get()
  async getAll(): Promise<Account[]> {
    return this.listUseCase.execute();
  }

  @Get('with-fields')
  async getAllWithFields(): Promise<Array<Account & { fields: Record<string, unknown> }>> {
    return this.listWithFieldsUseCase.execute();
  }

  @Get(':id')
  async getById(@Param('id') id: string): Promise<Account | null> {
    return this.findByIdUseCase.execute(id);
  }

  @Get(':id/with-fields')
  async getByIdWithFields(
    @Param('id') id: string,
  ): Promise<(Account & { fields: Record<string, unknown> }) | null> {
    return this.findByIdWithFieldsUseCase.execute(id);
  }


  @Post()
  async create(@Body() dto: CreateAccountDto): Promise<Account> {
    return this.createUseCase.execute(dto);
  }

  @Patch(':id')
  async update(
    @Param('id') id: string,
    @Body() dto: UpdateAccountDto,
  ): Promise<Account | null> {
    return this.updateUseCase.execute(id, dto);
  }

  @Delete(':id')
  async remove(@Param('id') id: string): Promise<Account | null> {
    return this.deleteUseCase.execute(id);
  }

}
