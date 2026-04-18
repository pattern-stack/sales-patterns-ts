import { Injectable } from '@nestjs/common';
import { ContactService } from '../contact.service';
import type { Contact } from '../contact.entity';

@Injectable()
export class FindContactByIdWithFieldsUseCase {
  constructor(private readonly service: ContactService) {}

  async execute(
    id: string,
  ): Promise<(Contact & { fields: Record<string, unknown> }) | null> {
    return this.service.findByIdWithFields(id);
  }
}
