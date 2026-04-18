/**
 * Declarative Query Use Cases for FieldValue
 * Generated from queries: block in entity YAML — do not edit directly.
 *
 * Each query is an injectable use case class that delegates to the repository.
 * Register all via `declarativeQueryClasses` in the module providers.
 */

import { Injectable } from '@nestjs/common';
import { FieldValueRepository } from '../field_value.repository';
import type { FieldValue } from '../field_value.entity';

@Injectable()
export class FindFieldValueByEntityIdAndEntityTypeUseCase {
  constructor(private readonly repository: FieldValueRepository) {}

  async execute(entityId: string, entityType: 'opportunity' | 'account' | 'contact'): Promise<FieldValue[]> {
    return this.repository.findByEntityIdAndEntityType(entityId, entityType);
  }
}

@Injectable()
export class FindFieldValueByEntityIdAndFieldDefinitionIdUseCase {
  constructor(private readonly repository: FieldValueRepository) {}

  async execute(entityId: string, fieldDefinitionId: string): Promise<FieldValue | null> {
    return this.repository.findByEntityIdAndFieldDefinitionId(entityId, fieldDefinitionId);
  }
}

@Injectable()
export class FindFieldValueByUserIdAndEntityTypeUseCase {
  constructor(private readonly repository: FieldValueRepository) {}

  async execute(userId: string, entityType: 'opportunity' | 'account' | 'contact'): Promise<FieldValue[]> {
    return this.repository.findByUserIdAndEntityType(userId, entityType);
  }
}

export const declarativeQueryClasses = [
  FindFieldValueByEntityIdAndEntityTypeUseCase,
  FindFieldValueByEntityIdAndFieldDefinitionIdUseCase,
  FindFieldValueByUserIdAndEntityTypeUseCase,
];
