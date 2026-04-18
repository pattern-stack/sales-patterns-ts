import { Controller, Get, Param } from '@nestjs/common';
import { FindAccountByIdUseCase } from './use-cases/find-account-by-id.use-case';
import { ListAccountsUseCase } from './use-cases/list-accounts.use-case';
import type { Account } from './account.entity';
// Write use cases must be hand-written. Import them here when ready.

@Controller('accounts')
export class AccountController {
  constructor(
    // All routes go through use cases (ADR-003 — no controller → service shortcuts)
    private readonly findByIdUseCase: FindAccountByIdUseCase,
    private readonly listUseCase: ListAccountsUseCase,
    // TODO: inject hand-written write use cases here
  ) {}

  @Get()
  async getAll(): Promise<Account[]> {
    return this.listUseCase.execute();
  }

  @Get(':id')
  async getById(@Param('id') id: string): Promise<Account | null> {
    return this.findByIdUseCase.execute(id);
  }

  // TODO: Add write routes. Each must call a hand-written use case, not the service.
  // Example:
  // @Post()
  // async create(@Body() dto: CreateAccountDto): Promise<Account> {
  //   return this.createUseCase.execute(dto);
  // }
}
