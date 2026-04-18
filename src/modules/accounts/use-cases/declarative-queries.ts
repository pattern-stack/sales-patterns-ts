/**
 * Declarative Query Use Cases for Account
 * Generated from queries: block in entity YAML — do not edit directly.
 *
 * Each query is an injectable use case class that delegates to the repository.
 * Register all via `declarativeQueryClasses` in the module providers.
 */

import { Injectable } from '@nestjs/common';
import { AccountRepository } from '../account.repository';
import type { Account } from '../account.entity';

@Injectable()
export class FindAccountByUserIdUseCase {
  constructor(private readonly repository: AccountRepository) {}

  async execute(userId: string): Promise<Account[]> {
    return this.repository.findByUserId(userId);
  }
}

@Injectable()
export class FindAccountByUserIdAndParentAccountIdUseCase {
  constructor(private readonly repository: AccountRepository) {}

  async execute(userId: string, parentAccountId: string): Promise<Account[]> {
    return this.repository.findByUserIdAndParentAccountId(userId, parentAccountId);
  }
}

@Injectable()
export class FindAccountByUserIdAndEmailDomainUseCase {
  constructor(private readonly repository: AccountRepository) {}

  async execute(userId: string, emailDomain: string): Promise<Account[]> {
    return this.repository.findByUserIdAndEmailDomain(userId, emailDomain);
  }
}

@Injectable()
export class FindAccountByUserIdAndExternalIdUseCase {
  constructor(private readonly repository: AccountRepository) {}

  async execute(userId: string, externalId: string): Promise<Account | null> {
    return this.repository.findByUserIdAndExternalId(userId, externalId);
  }
}

export const declarativeQueryClasses = [
  FindAccountByUserIdUseCase,
  FindAccountByUserIdAndParentAccountIdUseCase,
  FindAccountByUserIdAndEmailDomainUseCase,
  FindAccountByUserIdAndExternalIdUseCase,
];
