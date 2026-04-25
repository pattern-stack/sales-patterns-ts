/**
 * HAND-EXTENDED GENERATED FILE
 *
 * `sync_subscriptions` is a configuration/cursor table for the sync
 * subsystem. Cursor updates happen on every sync run; lifecycle emission
 * from BaseService would publish per-field change events for cursor JSON
 * mutations — defeating the idempotent sync design (validator R1 F1,
 * spec/2026-04-25-converge-crm-sync-on-subsystem.md).
 *
 * The carve-out is the `BaseService.emitLifecycleEvents` flag. Setting it
 * to `false` short-circuits `_shouldEmit()` so create/update/delete never
 * call the event bus, regardless of whether one is wired in.
 *
 * Preserve across regenerations — see `docs/hand-extended-generated-files.md`.
 */
import { Injectable, Inject, Optional } from '@nestjs/common';
import { WithAnalytics } from '@shared/base-classes/with-analytics';
import { EVENT_BUS } from '@shared/constants/tokens';
import { BaseService } from '@shared/base-classes/base-service';
import { SyncSubscriptionRepository } from './sync_subscription.repository';
import type { SyncSubscription } from './sync_subscription.entity';

@Injectable()
export class SyncSubscriptionService extends WithAnalytics(
  BaseService<SyncSubscriptionRepository, SyncSubscription>,
) {
  protected override readonly entityName = 'sync_subscription';

  /** Audit-table — suppress lifecycle emission. See banner. */
  protected override emitLifecycleEvents = false;

  /** Injected by NestJS when EventsModule is registered. */
  @Optional() @Inject(EVENT_BUS)
  protected override eventBus: any = undefined;

  constructor(
    protected override readonly repository: SyncSubscriptionRepository,
  ) {
    super(repository);
  }

  // Lifecycle events are intentionally suppressed — see banner.
  //
  // Inherited from BaseService:
  //   findById, findByIds, list, count, exists, create, update, delete

  /**
   * Read pass-through used by `CrmSubscriptionSeeder` on the
   * INSERT-ON-CONFLICT-DO-NOTHING fallback path. Surfacing the repo's
   * declarative query at the service layer keeps callers aligned with
   * ADR-9 (mandatory service boundary). Read shape: returns 0..n rows
   * matching (integration_id, adapter, domain).
   *
   * Per spec/2026-04-25-converge-crm-sync-on-subsystem.md §Design §4.
   */
  async findByIntegrationIdAndAdapterAndDomain(
    integrationId: string,
    adapter: string,
    domain: string,
  ): Promise<SyncSubscription[]> {
    return this.repository.findByIntegrationIdAndAdapterAndDomain(
      integrationId,
      adapter,
      domain,
    );
  }
}
