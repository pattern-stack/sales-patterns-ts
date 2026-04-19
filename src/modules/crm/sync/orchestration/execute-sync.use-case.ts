import type { SyncSubscription } from '@modules/sync_subscriptions/sync_subscription.entity';
import type {
  Change,
  IChangeSource,
  ICursorStore,
  IFieldDiffer,
  ISyncSink,
} from '../protocols';
import type { ILoopbackFingerprintStore } from '../../loopback/loopback-fingerprint.store';
import type { SyncAction, SyncRunRecorderService } from './sync-run-recorder.service';

/**
 * Convert the sync run's entity_type to the CrmEntityType union used by the
 * existing loopback store (temporary — until fingerprint store is generalized
 * to `string`).
 */
type CrmEntityType = 'opportunity' | 'account' | 'contact';

export interface ExecuteSyncInput<T extends { externalId?: string | null; userId?: string }> {
  /** The subscription row that owns this run's cursor. */
  subscription: SyncSubscription;
  /** Typed change stream — where the data comes from. */
  source: IChangeSource<T>;
  /** Where to write locally — per-entity, EAV-aware. */
  sink: ISyncSink<T>;
  /** Comparison engine — default DeepEqualDiffer. */
  differ: IFieldDiffer<T>;
  /** Required — the run log this run writes to. */
  recorder: SyncRunRecorderService;
  /** Where cursors persist. */
  cursors: ICursorStore;
  /**
   * Optional loopback suppression store. Present for CRM (active), absent
   * for integrations that never write back.
   */
  loopback?: ILoopbackFingerprintStore;
  /** Drives `sync_runs.action`. */
  action: SyncAction;
  /** Provider name — persists on every row and run log (e.g. 'salesforce-crm'). */
  provider: string;
  /** Integration row id, for run-log attribution. */
  integrationId: string | null;
  /** User id for record attribution on inserts. Required on create paths. */
  userId: string;
}

export interface ExecuteSyncResult {
  runId: string;
  status: 'success' | 'failed' | 'no_changes';
  counts: {
    found: number;
    created: number;
    updated: number;
    deleted: number;
    noop: number;
    loopbackSkipped: number;
    failed: number;
  };
}

/**
 * The only sync loop in the codebase.
 *
 * Per spec 2026-04-19-sync-engine-protocols.md §2. Generic over T so each
 * canonical entity gets its own orchestration at the type level; strategies
 * stay typed end-to-end.
 *
 * Flow per `Change<T>`:
 *   1. loopback check (if store present) → skip if our own echo
 *   2. diff against local state via sink.findByExternalId
 *   3. if diff is 'noop' → record noop item, no write
 *   4. apply via sink.upsertByExternalId (or softDeleteByExternalId)
 *   5. record sync_run_item with structured changed_fields
 *   6. advance subscription cursor to whatever the change carried
 *
 * Event emission is deliberately NOT here — events belong to the
 * transactional outbox pattern (events subsystem), emitted on commit by the
 * sink/service layer. Phase 2+ wires the emit.
 */
export class ExecuteSyncUseCase<
  T extends { externalId?: string | null; userId?: string },
> {
  async execute(input: ExecuteSyncInput<T>): Promise<ExecuteSyncResult> {
    const {
      subscription,
      source,
      sink,
      differ,
      recorder,
      cursors,
      loopback,
      action,
      provider,
      integrationId,
      userId,
    } = input;

    const cursorBefore = await cursors.get(subscription.id);
    const run = await recorder.startRun({
      integrationId,
      subscriptionId: subscription.id,
      provider,
      direction: 'inbound',
      action,
      entityType: subscription.domain,
      cursorBefore,
    });

    const counts = {
      found: 0,
      created: 0,
      updated: 0,
      deleted: 0,
      noop: 0,
      loopbackSkipped: 0,
      failed: 0,
    };
    let latestCursor: unknown = cursorBefore;
    let terminalError: string | null = null;

    try {
      for await (const change of source.listChanges(subscription)) {
        counts.found += 1;
        latestCursor = change.cursor ?? latestCursor;

        try {
          const entityType = subscription.domain;

          // 1. Loopback suppression — skip if this is our own echo
          if (
            loopback &&
            isCrmEntityType(entityType) &&
            (await isLoopbackEcho(loopback, entityType, change))
          ) {
            counts.loopbackSkipped += 1;
            await recorder.recordItem(run.id, {
              entityType,
              externalId: change.externalId,
              localId: null,
              operation: 'noop_loopback',
              changedFields: {},
            });
            continue;
          }

          // 2. Delete path
          if (change.operation === 'deleted') {
            const existing = await sink.findByExternalId(change.externalId);
            if (existing === null) {
              counts.noop += 1;
              await recorder.recordItem(run.id, {
                entityType,
                externalId: change.externalId,
                localId: null,
                operation: 'noop',
                changedFields: {},
              });
              continue;
            }
            await sink.softDeleteByExternalId(change.externalId, userId);
            counts.deleted += 1;
            await recorder.recordItem(run.id, {
              entityType,
              externalId: change.externalId,
              localId: (existing as { id?: string }).id ?? null,
              operation: 'deleted',
              changedFields: deleteDiffFromExisting(existing),
              title: extractTitle(existing),
            });
            continue;
          }

          // 3. Diff new-vs-existing
          const existing = await sink.findByExternalId(change.externalId);
          const diffOrNoop = differ.diff(
            existing as T | null,
            change.record,
            change.providerChangedFields,
          );

          if (diffOrNoop === 'noop') {
            counts.noop += 1;
            await recorder.recordItem(run.id, {
              entityType,
              externalId: change.externalId,
              localId: (existing as { id?: string } | null)?.id ?? null,
              operation: 'noop',
              changedFields: {},
              title: extractTitle(existing),
            });
            continue;
          }

          // 4. Apply
          const saved = await sink.upsertByExternalId({
            ...change.record,
            userId,
          } as T & { userId: string });

          const operation = existing === null ? 'created' : 'updated';
          if (operation === 'created') counts.created += 1;
          else counts.updated += 1;

          await recorder.recordItem(run.id, {
            entityType,
            externalId: change.externalId,
            localId: (saved as { id?: string }).id ?? null,
            operation,
            changedFields: diffOrNoop,
            title: extractTitle(saved),
          });
        } catch (itemErr) {
          counts.failed += 1;
          await recorder.recordItem(run.id, {
            entityType: subscription.domain,
            externalId: change.externalId,
            localId: null,
            operation: change.operation === 'deleted' ? 'deleted' : 'updated',
            status: 'failed',
            changedFields: {},
            error: itemErr instanceof Error ? itemErr.message : String(itemErr),
          });
        }
      }

      // 5. Persist cursor (if any progress) + close run
      if (latestCursor !== null && latestCursor !== undefined) {
        await cursors.put(subscription.id, latestCursor);
      }

      const status: ExecuteSyncResult['status'] =
        counts.failed > 0
          ? 'failed'
          : counts.created + counts.updated + counts.deleted === 0
            ? 'no_changes'
            : 'success';

      await recorder.completeRun(
        run.id,
        {
          status,
          recordsFound: counts.found,
          recordsProcessed: counts.created + counts.updated + counts.deleted,
          cursorAfter: latestCursor,
        },
        run.startedAt,
      );

      return { runId: run.id, status, counts };
    } catch (runErr) {
      terminalError = runErr instanceof Error ? runErr.message : String(runErr);
      await recorder.completeRun(
        run.id,
        {
          status: 'failed',
          recordsFound: counts.found,
          recordsProcessed: counts.created + counts.updated + counts.deleted,
          cursorAfter: latestCursor,
          error: terminalError,
        },
        run.startedAt,
      );
      throw runErr;
    }
  }
}

function isCrmEntityType(s: string): s is CrmEntityType {
  return s === 'opportunity' || s === 'account' || s === 'contact';
}

async function isLoopbackEcho(
  store: ILoopbackFingerprintStore,
  entityType: CrmEntityType,
  change: Change<unknown>,
): Promise<boolean> {
  const recorded = await store.check(entityType, change.externalId);
  if (recorded === null) return false;
  // Phase 1 — present-fingerprint means "we just wrote this." Simple skip.
  // Phase 2 — compare incoming record fingerprint vs stored to confirm match.
  return true;
}

function deleteDiffFromExisting(existing: unknown): Record<string, { from: unknown; to: null }> {
  const diff: Record<string, { from: unknown; to: null }> = {};
  if (existing === null || typeof existing !== 'object') return diff;
  for (const [k, v] of Object.entries(existing as Record<string, unknown>)) {
    if (v === null || v === undefined) continue;
    if (k === 'id' || k === 'createdAt' || k === 'updatedAt' || k === 'deletedAt') continue;
    diff[k] = { from: v instanceof Date ? v.toISOString() : v, to: null };
  }
  return diff;
}

function extractTitle(entity: unknown): string | null {
  if (entity === null || typeof entity !== 'object') return null;
  const obj = entity as Record<string, unknown>;
  return (
    (typeof obj.name === 'string' && obj.name) ||
    (typeof obj.firstName === 'string' && typeof obj.lastName === 'string'
      ? `${obj.firstName} ${obj.lastName}`.trim()
      : null) ||
    (typeof obj.email === 'string' && obj.email) ||
    null
  );
}
