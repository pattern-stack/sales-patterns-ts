import { Injectable } from '@nestjs/common';
import type { SyncRun } from '@modules/sync_runs/sync_run.entity';
import { SyncRunService } from '@modules/sync_runs/sync_run.service';
import type { SyncRunItem } from '@modules/sync_run_items/sync_run_item.entity';
import { SyncRunItemService } from '@modules/sync_run_items/sync_run_item.service';
import { FieldDiffSchema, type FieldDiff } from '../protocols';

export type SyncDirection = 'inbound' | 'outbound';
export type SyncAction = 'poll' | 'cdc' | 'webhook' | 'manual' | 'writeback';
export type SyncRunStatus = 'running' | 'success' | 'failed' | 'no_changes';
export type ItemOperation = 'created' | 'updated' | 'deleted' | 'noop' | 'noop_loopback';
export type ItemStatus = 'success' | 'failed';

export interface StartRunInput {
  integrationId: string | null;
  subscriptionId: string | null;
  provider: string;
  direction: SyncDirection;
  action: SyncAction;
  entityType: string | null;
  cursorBefore: unknown;
}

export interface RecordItemInput {
  entityType: string;
  externalId: string;
  localId: string | null;
  operation: ItemOperation;
  status?: ItemStatus;
  changedFields: FieldDiff;
  title?: string | null;
  error?: string | null;
}

export interface CompleteRunInput {
  status: Exclude<SyncRunStatus, 'running'>;
  recordsFound: number;
  recordsProcessed: number;
  cursorAfter: unknown;
  error?: string | null;
}

/**
 * Thin composition of SyncRunService + SyncRunItemService.
 *
 * Wraps the lifecycle of a sync run: startRun → recordItem* → completeRun.
 * Validates `changed_fields` against FieldDiffSchema on every item write so
 * the structured-jsonb invariant (ADR-0003) is enforced at the edge rather
 * than trusted from callers.
 *
 * Not a use case — it's a service. Use cases (ExecuteSyncUseCase,
 * ExecuteWritebackUseCase) compose this alongside the change source + sink.
 */
@Injectable()
export class SyncRunRecorderService {
  constructor(
    private readonly runs: SyncRunService,
    private readonly items: SyncRunItemService,
  ) {}

  async startRun(input: StartRunInput): Promise<SyncRun> {
    const now = new Date();
    return this.runs.create({
      integrationId: input.integrationId ?? undefined,
      subscriptionId: input.subscriptionId ?? undefined,
      provider: input.provider,
      direction: input.direction,
      action: input.action,
      entityType: input.entityType ?? undefined,
      status: 'running',
      recordsFound: 0,
      recordsProcessed: 0,
      cursorBefore: input.cursorBefore ?? undefined,
      startedAt: now,
    } as Partial<SyncRun>);
  }

  async recordItem(runId: string, input: RecordItemInput): Promise<SyncRunItem> {
    const validated = FieldDiffSchema.parse(input.changedFields);
    return this.items.create({
      syncRunId: runId,
      entityType: input.entityType,
      externalId: input.externalId,
      localId: input.localId ?? undefined,
      operation: input.operation,
      status: input.status ?? 'success',
      changedFields: validated,
      title: input.title ?? undefined,
      error: input.error ?? undefined,
      createdAt: new Date(),
    } as Partial<SyncRunItem>);
  }

  async completeRun(
    runId: string,
    input: CompleteRunInput,
    runStartedAt: Date,
  ): Promise<SyncRun> {
    const completedAt = new Date();
    return this.runs.update(runId, {
      status: input.status,
      recordsFound: input.recordsFound,
      recordsProcessed: input.recordsProcessed,
      cursorAfter: input.cursorAfter ?? undefined,
      error: input.error ?? undefined,
      completedAt,
      durationMs: completedAt.getTime() - runStartedAt.getTime(),
    } as Partial<SyncRun>);
  }
}
