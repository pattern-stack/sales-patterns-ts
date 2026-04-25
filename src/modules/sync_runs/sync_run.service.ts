/**
 * HAND-EXTENDED GENERATED FILE
 *
 * `sync_runs` is an audit/storage table for the sync subsystem. Lifecycle
 * emission from BaseService would publish ~100+ events per "no-op" sync
 * (validator R1 F1) — defeating the idempotent sync design that landed in
 * spec/2026-04-25-converge-crm-sync-on-subsystem.md.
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
import { SyncRunRepository } from './sync_run.repository';
import type { SyncRun } from './sync_run.entity';

@Injectable()
export class SyncRunService extends WithAnalytics(
  BaseService<SyncRunRepository, SyncRun>,
) {
  protected override readonly entityName = 'sync_run';

  /** Audit-table — suppress lifecycle emission. See banner. */
  protected override emitLifecycleEvents = false;

  /** Injected by NestJS when EventsModule is registered. */
  @Optional() @Inject(EVENT_BUS)
  protected override eventBus: any = undefined;

  constructor(
    protected override readonly repository: SyncRunRepository,
  ) {
    super(repository);
  }

  // Lifecycle events are intentionally suppressed — see banner.
  //
  // Inherited from BaseService:
  //   findById, findByIds, list, count, exists, create, update, delete
}
