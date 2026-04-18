import { Injectable } from '@nestjs/common';
import { ContactService } from '../contact.service';
import type { Contact } from '../contact.entity';

@Injectable()
export class FindContactByIdUseCase {
  constructor(private readonly service: ContactService) {}

  async execute(id: string): Promise<Contact | null> {
    return this.service.findById(id);
  }
}
