/**
 * Sync subsystem — shared barrel export.
 *
 * Re-exports the upstream `@pattern-stack/codegen` runtime sync primitives
 * under the `@shared/subsystems/sync` alias that codegen-emitted factory
 * modules (#226-7) import from. The upstream package is the single source
 * of truth for the primitive classes and protocols.
 *
 * The dealbrain-local `@subsystems/sync` barrel (`src/subsystems/sync/`)
 * re-exports a subset of these + adds local backends (PostgresCursorStore,
 * SyncRunRecorderService). Hand-authored code that predates #226-7 imports
 * from `@subsystems/sync`; codegen-emitted modules import from here. Both
 * paths resolve to the same upstream runtime.
 */

export type {
  Change,
  ChangeSource,
  IChangeSource,
  SyncSubscriptionView,
} from "@pattern-stack/codegen/runtime/subsystems/sync/index";

export type { ICursorStore } from "@pattern-stack/codegen/runtime/subsystems/sync/index";

export type {
  DiffResult,
  FieldDiff,
  FieldDiffValue,
  IFieldDiffer,
} from "@pattern-stack/codegen/runtime/subsystems/sync/index";
export {
  FieldDiffSchema,
  FieldDiffValueSchema,
} from "@pattern-stack/codegen/runtime/subsystems/sync/index";

export type { ISyncSink } from "@pattern-stack/codegen/runtime/subsystems/sync/index";

export type {
  ILoopbackFingerprintStore,
} from "@pattern-stack/codegen/runtime/subsystems/sync/index";

export type {
  CursorStrategy,
  DetectionConfig,
  FieldMapping,
  PollDetection,
  ResolvedFilter,
  WebhookDetection,
} from "@pattern-stack/codegen/runtime/subsystems/sync/index";
export {
  CursorStrategySchema,
  DetectionConfigSchema,
  FieldMappingSchema,
  PollDetectionSchema,
  ResolvedFilterSchema,
  WebhookDetectionSchema,
} from "@pattern-stack/codegen/runtime/subsystems/sync/index";

export type {
  ChangeMiddleware,
  ChangeIterator,
  ComposeChangeMiddleware,
} from "@pattern-stack/codegen/runtime/subsystems/sync/index";

export { createLoopbackMiddleware } from "@pattern-stack/codegen/runtime/subsystems/sync/index";

export type {
  PollChangeSourceOptions,
  PollCursor,
  PollFetchCallback,
  PollFetchContext,
} from "@pattern-stack/codegen/runtime/subsystems/sync/index";
export { PollChangeSource } from "@pattern-stack/codegen/runtime/subsystems/sync/index";

export {
  SYNC_CHANGE_SOURCE,
  SYNC_CURSOR_STORE,
  SYNC_FIELD_DIFFER,
  SYNC_MODULE_OPTIONS,
  SYNC_MULTI_TENANT,
  SYNC_RUN_RECORDER,
  SYNC_SINK,
} from "@pattern-stack/codegen/runtime/subsystems/sync/index";

export { ExecuteSyncUseCase } from "@pattern-stack/codegen/runtime/subsystems/sync/index";
export { MissingTenantIdError } from "@pattern-stack/codegen/runtime/subsystems/sync/index";
