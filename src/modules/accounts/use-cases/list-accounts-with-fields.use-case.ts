import { Injectable } from '@nestjs/common';
import { AccountService } from '../account.service';
import type { Account } from '../account.entity';

@Injectable()
export class ListAccountsWithFieldsUseCase {
  constructor(private readonly service: AccountService) {}

  async execute(): Promise<Array<Account & { fields: Record<string, unknown> }>> {
    return this.service.listWithFields();
  }
}
