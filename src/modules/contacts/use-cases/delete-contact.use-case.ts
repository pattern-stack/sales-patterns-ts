import { Injectable, NotFoundException } from '@nestjs/common';
import { ContactService } from '../contact.service';

@Injectable()
export class DeleteContactUseCase {
  constructor(private readonly service: ContactService) {}

  async execute(id: string): Promise<void> {
    const existing = await this.service.findById(id);
    if (!existing) throw new NotFoundException(`Contact ${id} not found`);
    await this.service.delete(id);
  }
}
