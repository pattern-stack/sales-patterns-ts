/**
 * Declarative Query Use Cases for SyncRun
 * Generated from queries: block in entity YAML — do not edit directly.
 *
 * Each query is an injectable use case class that delegates to the repository.
 * Register all via `declarativeQueryClasses` in the module providers.
 */

import { Injectable } from '@nestjs/common';
import { SyncRunRepository } from '../sync_run.repository';
import type { SyncRun } from '../sync_run.entity';

@Injectable()
export class FindSyncRunByIntegrationIdUseCase {
  constructor(private readonly repository: SyncRunRepository) {}

  async execute(integrationId: string): Promise<SyncRun[]> {
    return this.repository.findByIntegrationId(integrationId);
  }
}

@Injectable()
export class FindSyncRunByIntegrationIdAndDirectionUseCase {
  constructor(private readonly repository: SyncRunRepository) {}

  async execute(integrationId: string, direction: 'inbound' | 'outbound'): Promise<SyncRun[]> {
    return this.repository.findByIntegrationIdAndDirection(integrationId, direction);
  }
}

@Injectable()
export class FindSyncRunBySubscriptionIdUseCase {
  constructor(private readonly repository: SyncRunRepository) {}

  async execute(subscriptionId: string): Promise<SyncRun[]> {
    return this.repository.findBySubscriptionId(subscriptionId);
  }
}

@Injectable()
export class FindSyncRunByStatusUseCase {
  constructor(private readonly repository: SyncRunRepository) {}

  async execute(status: 'running' | 'success' | 'failed' | 'no_changes'): Promise<SyncRun[]> {
    return this.repository.findByStatus(status);
  }
}

@Injectable()
export class FindSyncRunByStartedAtUseCase {
  constructor(private readonly repository: SyncRunRepository) {}

  async execute(startedAt: Date): Promise<SyncRun[]> {
    return this.repository.findByStartedAt(startedAt);
  }
}

export const declarativeQueryClasses = [
  FindSyncRunByIntegrationIdUseCase,
  FindSyncRunByIntegrationIdAndDirectionUseCase,
  FindSyncRunBySubscriptionIdUseCase,
  FindSyncRunByStatusUseCase,
  FindSyncRunByStartedAtUseCase,
];
