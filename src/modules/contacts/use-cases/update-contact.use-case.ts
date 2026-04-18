import { Injectable, NotFoundException } from '@nestjs/common';
import { ContactService } from '../contact.service';
import type { Contact } from '../contact.entity';
import type { UpdateContactDto } from '../dto/update-contact.dto';

@Injectable()
export class UpdateContactUseCase {
  constructor(private readonly service: ContactService) {}

  async execute(id: string, input: UpdateContactDto): Promise<Contact> {
    const existing = await this.service.findById(id);
    if (!existing) throw new NotFoundException(`Contact ${id} not found`);
    return this.service.update(id, input);
  }
}
