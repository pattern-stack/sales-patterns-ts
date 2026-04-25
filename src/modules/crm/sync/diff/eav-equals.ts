/**
 * Pure EAV cell-bag equality helpers.
 *
 * Lifted from `src/modules/crm/wiring/entity-sync-ports.ts:184-201`
 * (entry: spec/2026-04-25-converge-crm-sync-on-subsystem.md §Design §1).
 *
 * Compares only the keys present in `incoming` — keys in `existing` not present
 * in `incoming` are ignored (sync only ever overwrites keys it is told about;
 * absence in the incoming bag is not a deletion).
 *
 * Numeric-string tolerance: HubSpot/SFDC return ID-like fields (hs_object_id,
 * associatedcompanyid, etc.) as JSON strings, but historical writes have
 * landed some of those values as JSONB numbers. JSON.stringify alone would
 * see `"123"` ≠ `123` and force a write every sync. Same precedent as
 * `subsystems/sync/runtime/deep-equal-differ.ts`.
 *
 * No service or repository dependencies — keep this file pure so the
 * `CrmFieldDiffer` consuming it stays unit-testable without DI plumbing.
 */

export function eavBagEquals(
	existing: Record<string, unknown>,
	incoming: Record<string, unknown>,
): boolean {
	for (const [k, v] of Object.entries(incoming)) {
		if (!eavValueEquals(existing[k], v)) return false;
	}
	return true;
}

export function eavValueEquals(a: unknown, b: unknown): boolean {
	if (a === b) return true;
	if (a === null || a === undefined) return b === null || b === undefined;
	if (b === null || b === undefined) return false;
	if (typeof a === "string" && typeof b === "number") return a === String(b);
	if (typeof a === "number" && typeof b === "string") return String(a) === b;
	return JSON.stringify(a) === JSON.stringify(b);
}
