import { Injectable, NotFoundException } from '@nestjs/common';
import { AccountService } from '../account.service';
import type { Account } from '../account.entity';
import type { UpdateAccountDto } from '../dto/update-account.dto';

@Injectable()
export class UpdateAccountUseCase {
  constructor(private readonly service: AccountService) {}

  async execute(id: string, input: UpdateAccountDto): Promise<Account> {
    const existing = await this.service.findById(id);
    if (!existing) throw new NotFoundException(`Account ${id} not found`);
    return this.service.update(id, input);
  }
}
