/**
 * Declarative Query Use Cases for FieldDefinition
 * Generated from queries: block in entity YAML — do not edit directly.
 *
 * Each query is an injectable use case class that delegates to the repository.
 * Register all via `declarativeQueryClasses` in the module providers.
 */

import { Injectable } from '@nestjs/common';
import { FieldDefinitionRepository } from '../field_definition.repository';
import type { FieldDefinition } from '../field_definition.entity';

@Injectable()
export class FindFieldDefinitionByUserIdAndEntityTypeUseCase {
  constructor(private readonly repository: FieldDefinitionRepository) {}

  async execute(userId: string, entityType: 'opportunity' | 'account' | 'contact'): Promise<FieldDefinition[]> {
    return this.repository.findByUserIdAndEntityType(userId, entityType);
  }
}

@Injectable()
export class FindFieldDefinitionByUserIdAndEntityTypeAndKeyUseCase {
  constructor(private readonly repository: FieldDefinitionRepository) {}

  async execute(userId: string, entityType: 'opportunity' | 'account' | 'contact', key: string): Promise<FieldDefinition | null> {
    return this.repository.findByUserIdAndEntityTypeAndKey(userId, entityType, key);
  }
}

@Injectable()
export class FindFieldDefinitionByProviderAndEntityTypeUseCase {
  constructor(private readonly repository: FieldDefinitionRepository) {}

  async execute(provider: string, entityType: 'opportunity' | 'account' | 'contact'): Promise<FieldDefinition[]> {
    return this.repository.findByProviderAndEntityType(provider, entityType);
  }
}

export const declarativeQueryClasses = [
  FindFieldDefinitionByUserIdAndEntityTypeUseCase,
  FindFieldDefinitionByUserIdAndEntityTypeAndKeyUseCase,
  FindFieldDefinitionByProviderAndEntityTypeUseCase,
];
