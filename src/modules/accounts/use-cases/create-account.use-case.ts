import { Injectable } from '@nestjs/common';
import { AccountService } from '../account.service';
import type { Account } from '../account.entity';
import type { CreateAccountDto } from '../dto/create-account.dto';

@Injectable()
export class CreateAccountUseCase {
  constructor(private readonly service: AccountService) {}

  execute(input: CreateAccountDto): Promise<Account> {
    return this.service.create(input);
  }
}
