/**
 * HAND-EXTENDED GENERATED FILE
 *
 * `sync_run_items` is an audit/storage table for the sync subsystem.
 * Lifecycle emission from BaseService would publish one event per item
 * processed — many tens to hundreds per sync — defeating the idempotent
 * sync design (validator R1 F1, spec/2026-04-25-converge-crm-sync-on-subsystem.md).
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
import { SyncRunItemRepository } from './sync_run_item.repository';
import type { SyncRunItem } from './sync_run_item.entity';

@Injectable()
export class SyncRunItemService extends WithAnalytics(
  BaseService<SyncRunItemRepository, SyncRunItem>,
) {
  protected override readonly entityName = 'sync_run_item';

  /** Audit-table — suppress lifecycle emission. See banner. */
  protected override emitLifecycleEvents = false;

  /** Injected by NestJS when EventsModule is registered. */
  @Optional() @Inject(EVENT_BUS)
  protected override eventBus: any = undefined;

  constructor(
    protected override readonly repository: SyncRunItemRepository,
  ) {
    super(repository);
  }

  // Lifecycle events are intentionally suppressed — see banner.
  //
  // Inherited from BaseService:
  //   findById, findByIds, list, count, exists, create, update, delete
}
