/**
 * Declarative Query Use Cases for SyncRunItem
 * Generated from queries: block in entity YAML — do not edit directly.
 *
 * Each query is an injectable use case class that delegates to the repository.
 * Register all via `declarativeQueryClasses` in the module providers.
 */

import { Injectable } from '@nestjs/common';
import { SyncRunItemRepository } from '../sync_run_item.repository';
import type { SyncRunItem } from '../sync_run_item.entity';

@Injectable()
export class FindSyncRunItemBySyncRunIdUseCase {
  constructor(private readonly repository: SyncRunItemRepository) {}

  async execute(syncRunId: string): Promise<SyncRunItem[]> {
    return this.repository.findBySyncRunId(syncRunId);
  }
}

@Injectable()
export class FindSyncRunItemBySyncRunIdAndOperationUseCase {
  constructor(private readonly repository: SyncRunItemRepository) {}

  async execute(syncRunId: string, operation: 'created' | 'updated' | 'deleted' | 'noop' | 'noop_loopback'): Promise<SyncRunItem[]> {
    return this.repository.findBySyncRunIdAndOperation(syncRunId, operation);
  }
}

@Injectable()
export class FindSyncRunItemByExternalIdUseCase {
  constructor(private readonly repository: SyncRunItemRepository) {}

  async execute(externalId: string): Promise<SyncRunItem[]> {
    return this.repository.findByExternalId(externalId);
  }
}

@Injectable()
export class FindSyncRunItemByEntityTypeAndExternalIdUseCase {
  constructor(private readonly repository: SyncRunItemRepository) {}

  async execute(entityType: string, externalId: string): Promise<SyncRunItem[]> {
    return this.repository.findByEntityTypeAndExternalId(entityType, externalId);
  }
}

@Injectable()
export class FindSyncRunItemByExternalIdAndCreatedAtUseCase {
  constructor(private readonly repository: SyncRunItemRepository) {}

  async execute(externalId: string, createdAt: Date): Promise<SyncRunItem[]> {
    return this.repository.findByExternalIdAndCreatedAt(externalId, createdAt);
  }
}

export const declarativeQueryClasses = [
  FindSyncRunItemBySyncRunIdUseCase,
  FindSyncRunItemBySyncRunIdAndOperationUseCase,
  FindSyncRunItemByExternalIdUseCase,
  FindSyncRunItemByEntityTypeAndExternalIdUseCase,
  FindSyncRunItemByExternalIdAndCreatedAtUseCase,
];
