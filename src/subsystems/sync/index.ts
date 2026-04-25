/**
 * Sync subsystem — barrel export.
 *
 * Gate-1 slice (2026-04-20): the subsystem directory is established with
 * canonical homes for the sync protocol interfaces. Old paths under
 * `src/modules/crm/sync/protocols/` remain as re-export shims so existing
 * imports across the codebase don't need to change atomically. Follow-up:
 * sweep imports to `@subsystems/sync` and delete the shims (commit 5 of #11).
 *
 * Upstream target: `@pattern-stack/codegen` `runtime/subsystems/sync/`.
 * See `docs/stack-3-hubspot-adapter-findings.md` §HS-9.
 */

// Backends
export { PostgresCursorStore } from "./backends/postgres-cursor.store";
// Protocols
export type {
	Change,
	ChangeSource,
	IChangeSource,
} from "./protocols/change-source";
export type { ICursorStore } from "./protocols/cursor-store";
export type {
	DiffResult,
	FieldDiff,
	FieldDiffValue,
	IFieldDiffer,
} from "./protocols/field-diff";
export { FieldDiffSchema, FieldDiffValueSchema } from "./protocols/field-diff";
export type { ISyncSink } from "./protocols/sync-sink";
export {
	DEFAULT_IGNORE,
	DeepEqualDiffer,
	type DeepEqualDifferOptions,
} from "./runtime/deep-equal-differ";
// Runtime
export {
	type ExecuteSyncInput,
	type ExecuteSyncResult,
	ExecuteSyncUseCase,
} from "./runtime/execute-sync.use-case";
export {
	type CompleteRunInput,
	type ItemOperation,
	type ItemStatus,
	type RecordItemInput,
	type StartRunInput,
	type SyncAction,
	type SyncDirection,
	type SyncRunStatus,
	SyncRunRecorderService,
} from "./runtime/sync-run-recorder.service";
