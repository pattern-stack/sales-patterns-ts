/**
 * Declarative Query Use Cases for Contact
 * Generated from queries: block in entity YAML — do not edit directly.
 *
 * Each query is an injectable use case class that delegates to the repository.
 * Register all via `declarativeQueryClasses` in the module providers.
 */

import { Injectable } from '@nestjs/common';
import { ContactRepository } from '../contact.repository';
import type { Contact } from '../contact.entity';

@Injectable()
export class FindContactByUserIdUseCase {
  constructor(private readonly repository: ContactRepository) {}

  async execute(userId: string): Promise<Contact[]> {
    return this.repository.findByUserId(userId);
  }
}

@Injectable()
export class FindContactByUserIdAndAccountIdUseCase {
  constructor(private readonly repository: ContactRepository) {}

  async execute(userId: string, accountId: string): Promise<Contact[]> {
    return this.repository.findByUserIdAndAccountId(userId, accountId);
  }
}

@Injectable()
export class FindContactByUserIdAndEmailUseCase {
  constructor(private readonly repository: ContactRepository) {}

  async execute(userId: string, email: string): Promise<Contact[]> {
    return this.repository.findByUserIdAndEmail(userId, email);
  }
}

@Injectable()
export class FindContactByUserIdAndExternalIdUseCase {
  constructor(private readonly repository: ContactRepository) {}

  async execute(userId: string, externalId: string): Promise<Contact | null> {
    return this.repository.findByUserIdAndExternalId(userId, externalId);
  }
}

export const declarativeQueryClasses = [
  FindContactByUserIdUseCase,
  FindContactByUserIdAndAccountIdUseCase,
  FindContactByUserIdAndEmailUseCase,
  FindContactByUserIdAndExternalIdUseCase,
];
