/**
 * Declarative Query Use Cases for SyncSubscription
 * Generated from queries: block in entity YAML — do not edit directly.
 *
 * Each query is an injectable use case class that delegates to the repository.
 * Register all via `declarativeQueryClasses` in the module providers.
 */

import { Injectable } from '@nestjs/common';
import { SyncSubscriptionRepository } from '../sync_subscription.repository';
import type { SyncSubscription } from '../sync_subscription.entity';

@Injectable()
export class FindSyncSubscriptionByIntegrationIdUseCase {
  constructor(private readonly repository: SyncSubscriptionRepository) {}

  async execute(integrationId: string): Promise<SyncSubscription[]> {
    return this.repository.findByIntegrationId(integrationId);
  }
}

@Injectable()
export class FindSyncSubscriptionByIntegrationIdAndAdapterUseCase {
  constructor(private readonly repository: SyncSubscriptionRepository) {}

  async execute(integrationId: string, adapter: string): Promise<SyncSubscription[]> {
    return this.repository.findByIntegrationIdAndAdapter(integrationId, adapter);
  }
}

@Injectable()
export class FindSyncSubscriptionByIntegrationIdAndAdapterAndDomainUseCase {
  constructor(private readonly repository: SyncSubscriptionRepository) {}

  async execute(integrationId: string, adapter: string, domain: string): Promise<SyncSubscription[]> {
    return this.repository.findByIntegrationIdAndAdapterAndDomain(integrationId, adapter, domain);
  }
}

@Injectable()
export class FindSyncSubscriptionByIntegrationIdAndAdapterAndDomainAndExternalRefUseCase {
  constructor(private readonly repository: SyncSubscriptionRepository) {}

  async execute(integrationId: string, adapter: string, domain: string, externalRef: string): Promise<SyncSubscription | null> {
    return this.repository.findByIntegrationIdAndAdapterAndDomainAndExternalRef(integrationId, adapter, domain, externalRef);
  }
}

@Injectable()
export class FindSyncSubscriptionByEnabledAndAdapterUseCase {
  constructor(private readonly repository: SyncSubscriptionRepository) {}

  async execute(enabled: boolean, adapter: string): Promise<SyncSubscription[]> {
    return this.repository.findByEnabledAndAdapter(enabled, adapter);
  }
}

export const declarativeQueryClasses = [
  FindSyncSubscriptionByIntegrationIdUseCase,
  FindSyncSubscriptionByIntegrationIdAndAdapterUseCase,
  FindSyncSubscriptionByIntegrationIdAndAdapterAndDomainUseCase,
  FindSyncSubscriptionByIntegrationIdAndAdapterAndDomainAndExternalRefUseCase,
  FindSyncSubscriptionByEnabledAndAdapterUseCase,
];
