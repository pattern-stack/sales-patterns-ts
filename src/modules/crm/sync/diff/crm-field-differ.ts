/**
 * CRM-specific field differ. Wraps `DeepEqualDiffer<T>` to add EAV-bag
 * awareness via the lifted `eavBagEquals` helper.
 *
 * Per spec/2026-04-25-converge-crm-sync-on-subsystem.md §Design §1
 * (R1 #1 — Option A: orchestrator-level, sink-side check unreachable).
 *
 * Behavior:
 *   - Delegates column-level diffing to the wrapped `DeepEqualDiffer`. The
 *     base differ keeps `'fields'` in its ignore list (`DEFAULT_IGNORE`)
 *     because JSON.stringify equality on the EAV bag would false-positive
 *     on numeric-string drift; this wrapper handles `fields` separately.
 *   - Computes `eavBagEquals(existing.fields, incoming.fields)` with
 *     numeric-string tolerance.
 *   - Returns `'noop'` iff column-diff is `'noop'` AND EAV bags equal.
 *   - Otherwise merges the two: column changes (a `FieldDiff` record from
 *     the base) plus a `fields` entry of shape `{ from: existingFields,
 *     to: incomingFields }` when the EAV bag differs.
 *   - When `existing` is `null`, base differ produces a "creation" FieldDiff
 *     (every non-null column as `{ from: null, to: value }`); the wrapper
 *     adds a `fields` entry of `{ from: {}, to: incomingFields }` when the
 *     incoming bag is non-empty.
 */

import {
	DeepEqualDiffer,
	type DiffResult,
	type FieldDiff,
	type IFieldDiffer,
} from "@subsystems/sync";
import { eavBagEquals } from "./eav-equals";

export class CrmFieldDiffer<
	T extends Record<string, unknown> & { fields?: Record<string, unknown> },
> implements IFieldDiffer<T>
{
	constructor(private readonly base: DeepEqualDiffer<T>) {}

	diff(
		existing: T | null,
		incoming: T,
		providerChangedFields?: string[],
	): DiffResult {
		const columnDiff = this.base.diff(existing, incoming, providerChangedFields);
		const existingFields = (existing?.fields ?? {}) as Record<string, unknown>;
		const incomingFields = (incoming.fields ?? {}) as Record<string, unknown>;
		const fieldsEqual = eavBagEquals(existingFields, incomingFields);

		if (columnDiff === "noop" && fieldsEqual) return "noop";

		const merged: FieldDiff = columnDiff === "noop" ? {} : { ...columnDiff };
		if (!fieldsEqual) {
			merged.fields = { from: existingFields, to: incomingFields };
		}
		return merged;
	}
}
