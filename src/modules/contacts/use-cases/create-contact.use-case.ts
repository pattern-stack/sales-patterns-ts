import { Injectable } from '@nestjs/common';
import { ContactService } from '../contact.service';
import type { Contact } from '../contact.entity';
import type { CreateContactDto } from '../dto/create-contact.dto';

@Injectable()
export class CreateContactUseCase {
  constructor(private readonly service: ContactService) {}

  execute(input: CreateContactDto): Promise<Contact> {
    return this.service.create(input);
  }
}
