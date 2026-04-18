import { Injectable } from '@nestjs/common';
import { AccountService } from '../account.service';
import type { Account } from '../account.entity';

@Injectable()
export class FindAccountByIdWithFieldsUseCase {
  constructor(private readonly service: AccountService) {}

  async execute(
    id: string,
  ): Promise<(Account & { fields: Record<string, unknown> }) | null> {
    return this.service.findByIdWithFields(id);
  }
}
