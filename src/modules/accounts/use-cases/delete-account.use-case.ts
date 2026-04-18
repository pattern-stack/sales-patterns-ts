import { Injectable, NotFoundException } from '@nestjs/common';
import { AccountService } from '../account.service';

@Injectable()
export class DeleteAccountUseCase {
  constructor(private readonly service: AccountService) {}

  async execute(id: string): Promise<void> {
    const existing = await this.service.findById(id);
    if (!existing) throw new NotFoundException(`Account ${id} not found`);
    await this.service.delete(id);
  }
}
