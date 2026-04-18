import { Injectable } from '@nestjs/common';
import { AccountService } from '../account.service';
import type { Account } from '../account.entity';

@Injectable()
export class DeleteAccountUseCase {
  constructor(private readonly service: AccountService) {}

  async execute(id: string): Promise<Account | null> {
    return this.service.delete(id);
  }
}
