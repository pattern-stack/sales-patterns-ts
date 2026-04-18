import { Injectable } from '@nestjs/common';
import { ContactService } from '../contact.service';
import type { Contact } from '../contact.entity';

@Injectable()
export class ListContactsWithFieldsUseCase {
  constructor(private readonly service: ContactService) {}

  async execute(): Promise<Array<Contact & { fields: Record<string, unknown> }>> {
    return this.service.listWithFields();
  }
}
